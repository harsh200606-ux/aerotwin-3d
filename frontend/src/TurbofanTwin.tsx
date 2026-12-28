import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Grid,
  Html,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";

export type SectionId =
  | "fan"
  | "lpc"
  | "hpc"
  | "combustor"
  | "hpt"
  | "lpt"
  | "nozzle";

export type ColorMode = "metal" | "heatmap";

export interface TurbofanProps {
  healthMap?: Partial<Record<SectionId, number>>; // 0 (critical) .. 1 (healthy)
  selectedSection?: SectionId | null;
  onSelectSection?: (section: SectionId | null) => void;
  rpm?: number; // 0 .. 1.5
  explode?: number; // 0 .. 1
  cutaway?: boolean;
  showAirflow?: boolean;
  colorMode?: ColorMode;
}

const SECTION_META: Record<
  SectionId,
  { label: string; baseColor: string; explodeX: number; labelPos: [number, number, number] }
> = {
  fan: { label: "Fan Assembly", baseColor: "#cbd5e1", explodeX: -1.8, labelPos: [-2.25, 1.55, 0] },
  lpc: { label: "LP Compressor", baseColor: "#94a3b8", explodeX: -1.05, labelPos: [-1.25, 1.25, 0] },
  hpc: { label: "HP Compressor", baseColor: "#7c8fa6", explodeX: -0.35, labelPos: [-0.15, 1.15, 0] },
  combustor: { label: "Combustor", baseColor: "#475569", explodeX: 0.35, labelPos: [0.9, 1.15, 0] },
  hpt: { label: "HP Turbine", baseColor: "#9c7a5b", explodeX: 1.0, labelPos: [1.55, 1.15, 0] },
  lpt: { label: "LP Turbine", baseColor: "#7d6858", explodeX: 1.75, labelPos: [2.35, 1.3, 0] },
  nozzle: { label: "Exhaust Nozzle", baseColor: "#334155", explodeX: 2.6, labelPos: [3.4, 1.15, 0] },
};

// Cutaway arc leaving a clean ~130 deg front-upper window toward camera
const CUT_PHI_START = Math.PI * 0.42;
const CUT_PHI_LEN = Math.PI * 1.26;

const TMP_COLOR = new THREE.Color();
const TMP_BASE = new THREE.Color();
const TMP_EMISSIVE = new THREE.Color();
const C_GREEN = new THREE.Color("#10b981");
const C_AMBER = new THREE.Color("#f59e0b");
const C_RED = new THREE.Color("#ef4444");

function computeStatusColor(
  health: number,
  baseHex: string,
  mode: ColorMode,
  isHighlighted: boolean,
  outColor: THREE.Color,
  outEmissive: THREE.Color
): number {
  const h = THREE.MathUtils.clamp(health, 0, 1);
  TMP_BASE.set(baseHex);

  if (h >= 0.5) {
    TMP_COLOR.lerpColors(C_AMBER, C_GREEN, (h - 0.5) * 2);
  } else {
    TMP_COLOR.lerpColors(C_RED, C_AMBER, h * 2);
  }

  if (mode === "heatmap") {
    outColor.copy(TMP_COLOR);
  } else {
    // Preserve metallic look on healthy parts; ramp alert tint below 0.78
    const tint = THREE.MathUtils.clamp((0.78 - h) / 0.65, 0, 0.85);
    outColor.lerpColors(TMP_BASE, TMP_COLOR, tint);
  }

  outEmissive.copy(TMP_COLOR);
  const alertGlow = THREE.MathUtils.clamp((0.68 - h) / 0.68, 0, 1);
  return alertGlow * 0.9 + (isHighlighted ? 0.35 : 0);
}

/** Instanced ring of airfoil-style blades oriented along the X-axis. */
function BladeRing({
  x,
  count,
  hubR,
  tipR,
  chord,
  thickness,
  pitch,
  sweep = 0,
  color,
  emissive = "#000000",
  emissiveIntensity = 0,
  metalness = 0.88,
  roughness = 0.24,
}: {
  x: number;
  count: number;
  hubR: number;
  tipR: number;
  chord: number;
  thickness: number;
  pitch: number;
  sweep?: number;
  color: string;
  emissive?: string;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const bladeLen = tipR - hubR;

  const geometry = useMemo(() => {
    // Tapered airfoil-like blade profile extruded along blade span (Y)
    const shape = new THREE.Shape();
    shape.moveTo(-chord * 0.5, 0);
    shape.quadraticCurveTo(-chord * 0.05, thickness * 0.65, chord * 0.5, 0);
    shape.quadraticCurveTo(-chord * 0.05, -thickness * 0.35, -chord * 0.5, 0);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: bladeLen,
      bevelEnabled: true,
      bevelThickness: thickness * 0.12,
      bevelSize: thickness * 0.08,
      bevelSegments: 2,
      steps: 1,
    });
    // Orient blade span along +Y, centered on chord/thickness
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, [bladeLen, chord, thickness]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const hub = new THREE.Object3D();
    const blade = new THREE.Object3D();
    hub.add(blade);

    for (let i = 0; i < count; i++) {
      hub.rotation.set((i / count) * Math.PI * 2, 0, 0);
      blade.position.set(0, hubR - 0.015, 0);
      blade.rotation.set(0, pitch, sweep);
      hub.updateMatrixWorld(true);
      mesh.setMatrixAt(i, blade.matrixWorld);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [count, hubR, pitch, sweep]);

  return (
    <instancedMesh
      ref={meshRef}
      position={[x, 0, 0]}
      args={[geometry, undefined, count]}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial
        color={color}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
        metalness={metalness}
        roughness={roughness}
      />
    </instancedMesh>
  );
}

/** Sealed hollow cutaway shell revolved around X-axis. */
function CutawayShell({
  outerPts,
  innerPts,
  cutaway,
  color,
  metalness = 0.72,
  roughness = 0.3,
  opacity = 1,
  capColor = "#1e293b",
}: {
  outerPts: [number, number][]; // [x, r]
  innerPts: [number, number][]; // [x, r] (reverse order or auto-reversed)
  cutaway: boolean;
  color: string;
  metalness?: number;
  roughness?: number;
  opacity?: number;
  capColor?: string;
}) {
  const { shellGeo, capGeo } = useMemo(() => {
    const closed: THREE.Vector2[] = [
      ...outerPts.map(([x, r]) => new THREE.Vector2(r, x)),
      ...[...innerPts].reverse().map(([x, r]) => new THREE.Vector2(r, x)),
      new THREE.Vector2(outerPts[0][1], outerPts[0][0]),
    ];

    const lathe = new THREE.LatheGeometry(
      closed,
      cutaway ? 56 : 72,
      cutaway ? CUT_PHI_START : 0,
      cutaway ? CUT_PHI_LEN : Math.PI * 2
    );
    lathe.rotateZ(-Math.PI / 2); // local Y -> world +X
    lathe.computeVertexNormals();

    // Flat cross-section end cap in XY (axial x, radial r)
    const shape = new THREE.Shape();
    shape.moveTo(outerPts[0][0], outerPts[0][1]);
    for (let i = 1; i < outerPts.length; i++) shape.lineTo(outerPts[i][0], outerPts[i][1]);
    for (let i = innerPts.length - 1; i >= 0; i--) shape.lineTo(innerPts[i][0], innerPts[i][1]);
    shape.closePath();

    const cap = new THREE.ShapeGeometry(shape);
    cap.computeVertexNormals();

    return { shellGeo: lathe, capGeo: cap };
  }, [outerPts, innerPts, cutaway]);

  useEffect(() => {
    return () => {
      shellGeo.dispose();
      capGeo.dispose();
    };
  }, [shellGeo, capGeo]);

  return (
    <group>
      <mesh geometry={shellGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color={color}
          metalness={metalness}
          roughness={roughness}
          side={THREE.DoubleSide}
          transparent={opacity < 1}
          opacity={opacity}
          depthWrite={opacity > 0.85}
        />
      </mesh>
      {cutaway && opacity > 0.9 && (
        <>
          <mesh geometry={capGeo} rotation={[CUT_PHI_START + Math.PI / 2, 0, 0]}>
            <meshStandardMaterial color={capColor} metalness={0.5} roughness={0.55} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={capGeo} rotation={[CUT_PHI_START + CUT_PHI_LEN + Math.PI / 2, 0, 0]}>
            <meshStandardMaterial color={capColor} metalness={0.5} roughness={0.55} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}
    </group>
  );
}

/** Instanced bypass & core airflow streaks. */
function AirflowParticles({ rpm, combustorHealth }: { rpm: number; combustorHealth: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = 96;

  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const isBypass = i < 58;
        return {
          isBypass,
          phase: (i * 0.6180339887) % 1,
          angle: (i * 2.3999632) % (Math.PI * 2),
          speed: isBypass ? 0.55 + (i % 5) * 0.05 : 0.85 + (i % 4) * 0.08,
          rOffset: ((i % 7) / 6 - 0.5) * 0.08,
        };
      }),
    []
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dt = Math.min(delta, 0.05) * Math.max(0.15, rpm);

    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      s.phase = (s.phase + dt * s.speed) % 1;

      // Skip particles on the cut-away side only lightly to avoid clutter? Keeping all looks fuller
      let x: number;
      let r: number;

      if (s.isBypass) {
        x = THREE.MathUtils.lerp(-3.4, 2.2, s.phase);
        r = 1.15 + s.rOffset + (x > 0.2 ? (x - 0.2) * 0.04 : 0);
        color.set("#38bdf8");
      } else {
        x = THREE.MathUtils.lerp(-2.8, 5.1, s.phase);
        if (x < 0.5) {
          r = 0.66 - ((x + 2.8) / 3.3) * 0.08 + s.rOffset * 0.4;
          color.set("#7dd3fc");
        } else if (x < 1.3) {
          r = 0.58 + s.rOffset * 0.3;
          color.set(combustorHealth < 0.4 ? "#ef4444" : "#fb923c");
        } else {
          const t = (x - 1.3) / 3.8;
          r = 0.6 + Math.sin(t * Math.PI) * 0.14 - t * 0.28 + s.rOffset * 0.5;
          color.set(combustorHealth < 0.4 ? "#f87171" : "#fbbf24");
        }
      }

      dummy.position.set(x, Math.sin(s.angle) * r, Math.cos(s.angle) * r);
      dummy.rotation.set(0, 0, Math.PI / 2);
      const streak = s.isBypass ? 0.24 : x > 1.2 ? 0.34 : 0.2;
      const fade = Math.sin(s.phase * Math.PI);
      dummy.scale.set(0.012, streak * (0.4 + fade * 0.8), 0.012);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <cylinderGeometry args={[1, 1, 1, 6]} />
      <meshBasicMaterial transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}

/** Core interactive 3D turbofan assembly (usable inside any R3F <Canvas>). */
export function TurbofanAssembly({
  healthMap = {},
  selectedSection = null,
  onSelectSection,
  rpm = 0.75,
  explode = 0,
  cutaway = true,
  showAirflow = true,
  colorMode = "metal",
}: TurbofanProps) {
  const [hovered, setHovered] = useState<SectionId | null>(null);

  // Refs for exploded-view axial offsets
  const secRefs = useRef<Partial<Record<SectionId, THREE.Group | null>>>({});
  // Refs for dual-spool rotation
  const lpFanRef = useRef<THREE.Group>(null);
  const lpLpcRef = useRef<THREE.Group>(null);
  const lpLptRef = useRef<THREE.Group>(null);
  const hpHpcRef = useRef<THREE.Group>(null);
  const hpHptRef = useRef<THREE.Group>(null);
  const flameRef = useRef<THREE.MeshStandardMaterial>(null);
  const exhaustRef = useRef<THREE.MeshBasicMaterial>(null);

  // Reusable geometries (nose cone, tailcone plug)
  const { spinnerGeo, plugGeo, chevronGeo } = useMemo(() => {
    const spPts = Array.from({ length: 16 }, (_, i) => {
      const t = i / 15;
      return new THREE.Vector2(Math.pow(t, 0.78) * 0.43, -3.35 + t * 0.8);
    });
    const sp = new THREE.LatheGeometry(spPts, 40);
    sp.rotateZ(-Math.PI / 2);

    const plPts = Array.from({ length: 16 }, (_, i) => {
      const t = i / 15;
      return new THREE.Vector2(Math.max(0.015, (1 - Math.pow(t, 1.15)) * 0.42), 2.86 + t * 1.48);
    });
    const pl = new THREE.LatheGeometry(plPts, 40);
    pl.rotateZ(-Math.PI / 2);

    // Subtle serrated chevron tooth for exhaust rim
    const chShape = new THREE.Shape();
    chShape.moveTo(0, -0.14);
    chShape.lineTo(0.32, 0);
    chShape.lineTo(0, 0.14);
    chShape.closePath();
    const ch = new THREE.ExtrudeGeometry(chShape, { depth: 0.025, bevelEnabled: false });
    ch.rotateX(Math.PI / 2);
    return { spinnerGeo: sp, plugGeo: pl, chevronGeo: ch };
  }, []);

  useEffect(() => {
    return () => {
      spinnerGeo.dispose();
      plugGeo.dispose();
      chevronGeo.dispose();
    };
  }, [spinnerGeo, plugGeo, chevronGeo]);

  // Nacelle & Core Splitter profiles (x, r)
  const nacelleOuter = useMemo<[number, number][]>(
    () => [
      [-2.62, 1.40],
      [-2.85, 1.42],
      [-2.96, 1.50],
      [-2.92, 1.59],
      [-2.50, 1.66],
      [-1.70, 1.67],
      [-0.75, 1.60],
      [0.28, 1.47],
      [0.40, 1.43],
    ],
    []
  );
  const nacelleInner = useMemo<[number, number][]>(
    () => [
      [-2.62, 1.40],
      [-1.60, 1.40],
      [-0.50, 1.39],
      [0.40, 1.39],
    ],
    []
  );

  const coreOuter = useMemo<[number, number][]>(
    () => [
      [-1.74, 0.96],
      [-1.55, 1.02],
      [-0.85, 0.90],
      [-0.10, 0.78],
      [0.52, 0.74],
      [1.24, 0.77],
      [1.82, 0.79],
      [2.82, 1.00],
      [2.86, 0.97],
    ],
    []
  );
  const coreInner = useMemo<[number, number][]>(
    () => [
      [-1.74, 0.94],
      [-0.85, 0.85],
      [0.48, 0.68],
      [1.26, 0.73],
      [1.82, 0.75],
      [2.86, 0.94],
    ],
    []
  );

  const nozzleOuter = useMemo<[number, number][]>(
    () => [
      [2.84, 0.99],
      [3.35, 0.84],
      [3.88, 0.61],
    ],
    []
  );
  const nozzleInner = useMemo<[number, number][]>(
    () => [
      [2.84, 0.93],
      [3.35, 0.79],
      [3.88, 0.57],
    ],
    []
  );

  // Resolve visual styling per section
  const styles = useMemo(() => {
    const out = {} as Record<SectionId, { color: string; emissive: string; emissiveIntensity: number }>;
    (Object.keys(SECTION_META) as SectionId[]).forEach((id) => {
      const h = healthMap[id] ?? 1;
      const intensity = computeStatusColor(
        h,
        SECTION_META[id].baseColor,
        colorMode,
        hovered === id || selectedSection === id,
        TMP_COLOR,
        TMP_EMISSIVE
      );
      out[id] = {
        color: `#${TMP_COLOR.getHexString()}`,
        emissive: `#${TMP_EMISSIVE.getHexString()}`,
        emissiveIntensity: intensity,
      };
    });
    return out;
  }, [healthMap, colorMode, hovered, selectedSection]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    // Dual-spool physics: LP spins slower, HP core spins ~1.85x faster
    const lpDelta = dt * rpm * 3.2;
    const hpDelta = dt * rpm * 6.0;
    if (lpFanRef.current) lpFanRef.current.rotation.x += lpDelta;
    if (lpLpcRef.current) lpLpcRef.current.rotation.x += lpDelta;
    if (lpLptRef.current) lpLptRef.current.rotation.x += lpDelta;
    if (hpHpcRef.current) hpHpcRef.current.rotation.x += hpDelta;
    if (hpHptRef.current) hpHptRef.current.rotation.x += hpDelta;

    // Smooth exploded-view interpolation
    (Object.keys(SECTION_META) as SectionId[]).forEach((id) => {
      const grp = secRefs.current[id];
      if (!grp) return;
      const targetX = SECTION_META[id].explodeX * explode;
      grp.position.x = THREE.MathUtils.lerp(grp.position.x, targetX, Math.min(1, dt * 8));
    });

    // Subtle combustion & exhaust pulse
    const combHealth = healthMap.combustor ?? 1;
    if (flameRef.current) {
      const overheat = Math.max(0, 1 - combHealth);
      flameRef.current.emissiveIntensity =
        (1.6 + overheat * 1.4) * (0.45 + rpm * 0.65) + Math.sin(t * 14) * 0.12;
    }
    if (exhaustRef.current) {
      exhaustRef.current.opacity =
        Math.min(0.45, rpm * 0.28) * (0.9 + Math.sin(t * 18) * 0.1);
    }
  });

  const bind = (id: SectionId) => ({
    onPointerOver: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      setHovered(id);
      document.body.style.cursor = "pointer";
    },
    onPointerOut: () => {
      setHovered((prev) => (prev === id ? null : prev));
      document.body.style.cursor = "auto";
    },
    onClick: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onSelectSection?.(selectedSection === id ? null : id);
    },
  });

  const activeLabel = hovered ?? selectedSection;

  return (
    <group>
      {/* Continuous central LP shaft & HP sleeve */}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0.1, 0, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 5.4, 24]} />
        <meshStandardMaterial color="#64748b" metalness={0.95} roughness={0.2} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0.45, 0, 0]}>
        <cylinderGeometry args={[0.24, 0.24, 2.5, 24]} />
        <meshStandardMaterial color="#475569" metalness={0.9} roughness={0.28} />
      </mesh>

      {/* Outer Bypass Nacelle (fades when exploded) */}
      <CutawayShell
        outerPts={nacelleOuter}
        innerPts={nacelleInner}
        cutaway={cutaway}
        color="#1f2937"
        metalness={0.78}
        roughness={0.28}
        opacity={Math.max(0.16, 1 - explode * 0.84)}
        capColor="#334155"
      />
      {/* Polished metallic intake lip accent ring */}
      <mesh position={[-2.94, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry
          args={[1.5, 0.045, 16, 64, cutaway ? CUT_PHI_LEN : Math.PI * 2]}
        />
        <meshStandardMaterial
          color="#cbd5e1"
          metalness={0.95}
          roughness={0.18}
          transparent={explode > 0.2}
          opacity={Math.max(0.2, 1 - explode * 0.8)}
        />
      </mesh>

      {/* Inner Core Splitter Casing */}
      <CutawayShell
        outerPts={coreOuter}
        innerPts={coreInner}
        cutaway={cutaway}
        color="#334155"
        metalness={0.8}
        roughness={0.34}
        opacity={Math.max(0.12, 1 - explode * 0.88)}
        capColor="#475569"
      />

      {/* 1. FAN ASSEMBLY */}
      <group ref={(el) => { secRefs.current.fan = el; }} {...bind("fan")}>
        <group ref={lpFanRef}>
          <mesh geometry={spinnerGeo} castShadow>
            <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.3} />
          </mesh>
          {/* Spiral tip band on spinner so rotation is obvious */}
          <mesh position={[-2.82, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.31, 0.27, 0.08, 32]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.6} roughness={0.3} />
          </mesh>
          {/* Fan hub disk */}
          <mesh position={[-2.28, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.45, 0.45, 0.56, 36]} />
            <meshStandardMaterial {...styles.fan} metalness={0.85} roughness={0.28} />
          </mesh>
          {/* 22 wide-chord swept titanium fan blades */}
          <BladeRing
            x={-2.28}
            count={22}
            hubR={0.43}
            tipR={1.36}
            chord={0.38}
            thickness={0.045}
            pitch={0.52}
            sweep={-0.12}
            {...styles.fan}
            metalness={0.92}
            roughness={0.2}
          />
        </group>
        {/* Stationary Outlet Guide Vanes (OGVs) */}
        <BladeRing
          x={-1.82}
          count={32}
          hubR={0.98}
          tipR={1.38}
          chord={0.18}
          thickness={0.022}
          pitch={-0.25}
          color="#64748b"
          metalness={0.85}
          roughness={0.32}
        />
      </group>

      {/* 2. LOW-PRESSURE COMPRESSOR (LPC) */}
      <group ref={(el) => { secRefs.current.lpc = el; }} {...bind("lpc")}>
        <group ref={lpLpcRef}>
          <mesh position={[-1.25, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.46, 0.52, 0.84, 32]} />
            <meshStandardMaterial {...styles.lpc} metalness={0.85} roughness={0.3} />
          </mesh>
          <BladeRing x={-1.52} count={28} hubR={0.46} tipR={0.93} chord={0.14} thickness={0.02} pitch={0.48} {...styles.lpc} />
          <BladeRing x={-1.24} count={32} hubR={0.48} tipR={0.87} chord={0.13} thickness={0.019} pitch={0.5} {...styles.lpc} />
          <BladeRing x={-0.96} count={34} hubR={0.50} tipR={0.82} chord={0.12} thickness={0.018} pitch={0.52} {...styles.lpc} />
        </group>
      </group>

      {/* 3. HIGH-PRESSURE COMPRESSOR (HPC) */}
      <group ref={(el) => { secRefs.current.hpc = el; }} {...bind("hpc")}>
        <group ref={hpHpcRef}>
          <mesh position={[-0.14, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.50, 0.54, 1.24, 32]} />
            <meshStandardMaterial {...styles.hpc} metalness={0.88} roughness={0.26} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <BladeRing
              key={i}
              x={-0.66 + i * 0.21}
              count={36 + i * 2}
              hubR={0.5 + i * 0.008}
              tipR={0.79 - i * 0.026}
              chord={0.095 - i * 0.005}
              thickness={0.014}
              pitch={0.55}
              {...styles.hpc}
            />
          ))}
        </group>
      </group>

      {/* 4. ANNULAR COMBUSTOR */}
      <group ref={(el) => { secRefs.current.combustor = el; }} {...bind("combustor")}>
        <mesh position={[0.9, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.69, 0.69, 0.72, 36, 1, true]} />
          <meshStandardMaterial
            {...styles.combustor}
            metalness={0.75}
            roughness={0.42}
            side={THREE.DoubleSide}
            transparent
            opacity={0.72}
          />
        </mesh>
        {/* Glowing annular flame core */}
        <mesh position={[0.9, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.56, 0.095, 16, 48]} />
          <meshStandardMaterial
            ref={flameRef}
            color="#fb923c"
            emissive="#f97316"
            emissiveIntensity={1.9}
            roughness={0.3}
          />
        </mesh>
        {/* 12 fuel injector nozzles */}
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[0.58, Math.sin(a) * 0.58, Math.cos(a) * 0.58]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.032, 0.042, 0.14, 12]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.85} roughness={0.25} />
            </mesh>
          );
        })}
      </group>

      {/* 5. HIGH-PRESSURE TURBINE (HPT) */}
      <group ref={(el) => { secRefs.current.hpt = el; }} {...bind("hpt")}>
        <group ref={hpHptRef}>
          <mesh position={[1.55, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.50, 0.48, 0.48, 32]} />
            <meshStandardMaterial {...styles.hpt} metalness={0.86} roughness={0.28} />
          </mesh>
          <BladeRing x={1.43} count={34} hubR={0.49} tipR={0.69} chord={0.11} thickness={0.018} pitch={-0.58} {...styles.hpt} />
          <BladeRing x={1.67} count={36} hubR={0.48} tipR={0.72} chord={0.115} thickness={0.018} pitch={-0.55} {...styles.hpt} />
        </group>
      </group>

      {/* 6. LOW-PRESSURE TURBINE (LPT) */}
      <group ref={(el) => { secRefs.current.lpt = el; }} {...bind("lpt")}>
        <group ref={lpLptRef}>
          <mesh position={[2.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.47, 0.43, 0.96, 32]} />
            <meshStandardMaterial {...styles.lpt} metalness={0.84} roughness={0.32} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <BladeRing
              key={i}
              x={1.98 + i * 0.24}
              count={38}
              hubR={0.47 - i * 0.012}
              tipR={0.75 + i * 0.06}
              chord={0.12 + i * 0.006}
              thickness={0.018}
              pitch={-0.52}
              {...styles.lpt}
            />
          ))}
        </group>
      </group>

      {/* 7. EXHAUST NOZZLE & TAILCONE */}
      <group ref={(el) => { secRefs.current.nozzle = el; }} {...bind("nozzle")}>
        <CutawayShell
          outerPts={nozzleOuter}
          innerPts={nozzleInner}
          cutaway={false}
          color={styles.nozzle.color}
          metalness={0.82}
          roughness={0.35}
        />
        {/* Serrated chevron teeth */}
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <mesh
              key={i}
              geometry={chevronGeo}
              position={[3.86, Math.sin(a) * 0.59, Math.cos(a) * 0.59]}
              rotation={[a, 0, -0.25]}
            >
              <meshStandardMaterial {...styles.nozzle} metalness={0.85} roughness={0.32} />
            </mesh>
          );
        })}
        {/* Central exhaust plug */}
        <mesh geometry={plugGeo} castShadow>
          <meshStandardMaterial color="#1e293b" metalness={0.82} roughness={0.36} />
        </mesh>
        {/* Subtle thermal exhaust plume */}
        <mesh position={[4.85, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[0.48, 2.2, 24, 1, true]} />
          <meshBasicMaterial
            ref={exhaustRef}
            color="#fb923c"
            transparent
            opacity={0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Animated Airflow Stream */}
      {showAirflow && <AirflowParticles rpm={rpm} combustorHealth={healthMap.combustor ?? 1} />}

      {/* Minimal contextual callout only for hovered / selected section */}
      {activeLabel && (
        <Html
          position={[
            SECTION_META[activeLabel].labelPos[0] + SECTION_META[activeLabel].explodeX * explode,
            SECTION_META[activeLabel].labelPos[1],
            SECTION_META[activeLabel].labelPos[2],
          ]}
          center
          distanceFactor={8}
          style={{ pointerEvents: "none" }}
        >
          <div className="rounded-lg border border-white/15 bg-slate-950/90 px-3 py-1.5 text-xs text-slate-100 shadow-xl backdrop-blur whitespace-nowrap">
            <div className="font-semibold tracking-wide">{SECTION_META[activeLabel].label}</div>
            <div>
              {healthMap[activeLabel] === undefined
                ? "Not assessed"
                : `Health Index: ${Math.round(healthMap[activeLabel]! * 100)}% (interpreted)`}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}

/** Ready-to-mount Canvas stage with aerospace lighting & technical grid. */
export default function TurbofanTwin(props: TurbofanProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [2.8, 2.3, 6.9], fov: 36 }}
      style={{ width: "100%", height: "100%", minHeight: 460, background: "#070b14" }}
    >
      <color attach="background" args={["#070b14"]} />
      <fog attach="fog" args={["#070b14", 12, 26]} />

      {/* Studio softbox reflections (offline, zero external HDR fetches) */}
      <Environment resolution={256} frames={1}>
        <Lightformer intensity={2.4} position={[0, 6, 4]} scale={[14, 3, 1]} color="#e0f2fe" />
        <Lightformer intensity={1.6} position={[-6, 2, -4]} rotation={[0, Math.PI / 2, 0]} scale={[10, 4, 1]} color="#bae6fd" />
        <Lightformer intensity={1.2} position={[6, -2, 3]} rotation={[0, -Math.PI / 2, 0]} scale={[10, 4, 1]} color="#fed7aa" />
      </Environment>

      <ambientLight intensity={0.28} />
      <directionalLight position={[5, 8, 6]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-6, 3, -5]} intensity={1.1} color="#7dd3fc" />

      <TurbofanAssembly {...props} />

      <Grid
        position={[0, -1.95, 0]}
        args={[24, 24]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor="#1e293b"
        sectionSize={2}
        sectionThickness={1}
        sectionColor="#334155"
        fadeDistance={16}
        infiniteGrid
      />
      <ContactShadows position={[0, -1.94, 0]} opacity={0.45} scale={12} blur={2.4} far={5} color="#000000" />

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.05}
        minDistance={3.2}
        maxDistance={14}
        maxPolarAngle={Math.PI * 0.58}
      />
    </Canvas>
  );
}