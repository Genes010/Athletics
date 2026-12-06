import type { Drawing, Pt } from "../store";

export function angleDeg(a: Pt, v: Pt, b: Pt): number {
  const a1 = Math.atan2(a.y - v.y, a.x - v.x);
  const a2 = Math.atan2(b.y - v.y, b.x - v.x);
  let d = Math.abs(a1 - a2) * (180 / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
}

/** Hoek van een lijn t.o.v. de horizontaal (handig voor romphoek, afzet, etc.). */
function lineDeg(a: Pt, b: Pt): number {
  let d = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) * (180 / Math.PI));
  if (d > 90) d = 180 - d;
  return d;
}

function Label({ x, y, text, color, size }: { x: number; y: number; text: string; color: string; size: number }) {
  return (
    <text
      x={x}
      y={y}
      fill={color}
      fontSize={size}
      fontWeight={700}
      fontFamily="system-ui, sans-serif"
      stroke="#000"
      strokeWidth={size / 6}
      paintOrder="stroke"
    >
      {text}
    </text>
  );
}

export function DrawingShape({ d, scale }: { d: Drawing; scale: number }) {
  const sw = 3 * scale;
  const fs = 22 * scale;
  const common = { stroke: d.color, strokeWidth: sw, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const [p, q, r] = d.points;
  switch (d.kind) {
    case "lijn":
      if (!q) return null;
      return (
        <g>
          <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} {...common} />
          <circle cx={p.x} cy={p.y} r={sw * 1.4} fill={d.color} />
          <circle cx={q.x} cy={q.y} r={sw * 1.4} fill={d.color} />
          <Label x={(p.x + q.x) / 2 + 8 * scale} y={(p.y + q.y) / 2 - 8 * scale} text={`${lineDeg(p, q).toFixed(1)}°`} color={d.color} size={fs} />
        </g>
      );
    case "pijl": {
      if (!q) return null;
      const ang = Math.atan2(q.y - p.y, q.x - p.x);
      const h = 18 * scale;
      const a1 = { x: q.x - h * Math.cos(ang - 0.45), y: q.y - h * Math.sin(ang - 0.45) };
      const a2 = { x: q.x - h * Math.cos(ang + 0.45), y: q.y - h * Math.sin(ang + 0.45) };
      return (
        <g>
          <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} {...common} />
          <polyline points={`${a1.x},${a1.y} ${q.x},${q.y} ${a2.x},${a2.y}`} {...common} />
        </g>
      );
    }
    case "cirkel": {
      if (!q) return null;
      return <circle cx={p.x} cy={p.y} r={Math.hypot(q.x - p.x, q.y - p.y)} {...common} />;
    }
    case "pen":
      return <polyline points={d.points.map((pt) => `${pt.x},${pt.y}`).join(" ")} {...common} />;
    case "hoek": {
      // points: arm A, hoekpunt V, arm B
      if (!q) return <circle cx={p.x} cy={p.y} r={sw * 1.4} fill={d.color} />;
      const v = q;
      if (!r) return <line x1={p.x} y1={p.y} x2={v.x} y2={v.y} {...common} />;
      const deg = angleDeg(p, v, r);
      const rad = Math.min(50 * scale, Math.hypot(p.x - v.x, p.y - v.y) * 0.5, Math.hypot(r.x - v.x, r.y - v.y) * 0.5);
      const s1 = Math.atan2(p.y - v.y, p.x - v.x);
      const s2 = Math.atan2(r.y - v.y, r.x - v.x);
      let delta = s2 - s1;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      const e1 = { x: v.x + rad * Math.cos(s1), y: v.y + rad * Math.sin(s1) };
      const e2 = { x: v.x + rad * Math.cos(s2), y: v.y + rad * Math.sin(s2) };
      const mid = s1 + delta / 2;
      return (
        <g>
          <polyline points={`${p.x},${p.y} ${v.x},${v.y} ${r.x},${r.y}`} {...common} />
          <path d={`M ${e1.x} ${e1.y} A ${rad} ${rad} 0 0 ${delta > 0 ? 1 : 0} ${e2.x} ${e2.y}`} {...common} strokeWidth={sw * 0.7} />
          {[p, v, r].map((pt, k) => (
            <circle key={k} cx={pt.x} cy={pt.y} r={sw * 1.4} fill={d.color} />
          ))}
          <Label x={v.x + (rad + 10 * scale) * Math.cos(mid) - fs * 0.8} y={v.y + (rad + 10 * scale) * Math.sin(mid) + fs * 0.35} text={`${deg.toFixed(1)}°`} color={d.color} size={fs} />
        </g>
      );
    }
  }
}
