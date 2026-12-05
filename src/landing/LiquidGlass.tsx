import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';

/*
 * Native Liquid Glass component adapted from rdev/liquid-glass-react
 * (https://github.com/rdev/liquid-glass-react) with white-background optical fixes:
 * - Procedural convex-lens & rounded-rect SDF displacement maps (no noisy JPEG artifacts)
 * - Clean edge clamping so white backgrounds never bleed dark/grey smudges
 * - Elastic mouse-tracking stretch & dynamic specular rim lighting
 * Original license and copyright notice: LiquidGlass.LICENSE.
 */

function smoothStep(a: number, b: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return clamped * clamped * (3 - 2 * clamped);
}

function roundedRectSDF(x: number, y: number, w: number, h: number, r: number): number {
  const qx = Math.abs(x) - w + r;
  const qy = Math.abs(y) - h + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

/** Generates a crisp Snell's-law spherical/pill refraction map for native SVG feDisplacementMap */
function generateLensDisplacementMap(width: number, height: number, shape: 'pill' | 'circle'): string {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) return '';
  const w = Math.max(64, Math.min(256, Math.round(width)));
  const h = Math.max(64, Math.min(256, Math.round(height)));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w - 0.5;
      const v = (y + 0.5) / h - 0.5;

      let dx = 0;
      let dy = 0;

      if (shape === 'circle') {
        const r = Math.hypot(u, v) * 2; // 0 at center, 1 at edge
        if (r < 1) {
          // True convex glass dome: smooth magnification in center + strong Snell refraction bend at rim
          const z = Math.sqrt(Math.max(0, 1 - r * r)); // hemisphere height
          const refract = (1 - z) * 0.85 + Math.pow(r, 3) * 0.45;
          const rimTaper = 1 - smoothStep(0.94, 1.0, r);
          const mag = refract * rimTaper;
          // Positive inward sampling = optical magnification (enlarges what is behind the glass)
          dx = -u * mag;
          dy = -v * mag;
        }
      } else {
        const sdf = roundedRectSDF(u, v, 0.44, 0.36, 0.32);
        if (sdf < 0) {
          const rim = smoothStep(-0.22, 0, sdf);
          const fade = 1 - smoothStep(-0.02, 0, sdf);
          const strength = rim * fade * 0.65;
          dx = -u * strength;
          dy = -v * strength;
        }
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round((dx + 0.5) * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round((dy + 0.5) * 255)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export interface NativeLiquidGlassProps {
  children?: ReactNode;
  shape?: 'pill' | 'circle';
  displacementScale?: number;
  blurPx?: number;
  saturation?: number;
  aberration?: number;
  elasticity?: number;
  cornerRadius?: number;
  padding?: string;
  mouseContainer?: RefObject<HTMLElement | null>;
  className?: string;
  style?: CSSProperties;
}

export function NativeLiquidGlass({
  children,
  shape = 'pill',
  displacementScale = 28,
  blurPx = 2,
  saturation = 155,
  aberration = 2,
  elasticity = 0.22,
  cornerRadius = 999,
  padding = '8px 18px',
  mouseContainer,
  className = '',
  style,
}: NativeLiquidGlassProps) {
  const rawId = useId();
  const filterId = `cl-lg-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: shape === 'circle' ? 168 : 260, height: shape === 'circle' ? 168 : 40 });
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [elastic, setElastic] = useState({ tx: 0, ty: 0, sx: 1, sy: 1 });
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setSize({ width: Math.round(r.width), height: Math.round(r.height) });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const mapUrl = useMemo(
    () => generateLensDisplacementMap(size.width, size.height, shape),
    [size.width, size.height, shape],
  );

  const onMove = useCallback(
    (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;

      const edgeX = Math.max(0, Math.abs(dx) - rect.width / 2);
      const edgeY = Math.max(0, Math.abs(dy) - rect.height / 2);
      const edgeDist = Math.hypot(edgeX, edgeY);
      const zone = 220;

      if (edgeDist > zone) {
        setElastic({ tx: 0, ty: 0, sx: 1, sy: 1 });
        return;
      }

      const fade = 1 - edgeDist / zone;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      const stretch = Math.min(dist / 260, 1) * elasticity * fade;

      setMouseOffset({
        x: Math.max(-50, Math.min(50, (dx / Math.max(1, rect.width)) * 80)),
        y: Math.max(-50, Math.min(50, (dy / Math.max(1, rect.height)) * 80)),
      });

      setElastic({
        tx: dx * elasticity * 0.08 * fade,
        ty: dy * elasticity * 0.08 * fade,
        sx: Math.max(0.92, 1 + Math.abs(nx) * stretch * 0.16 - Math.abs(ny) * stretch * 0.08),
        sy: Math.max(0.92, 1 + Math.abs(ny) * stretch * 0.16 - Math.abs(nx) * stretch * 0.08),
      });
    },
    [elasticity],
  );

  const onLeave = useCallback(() => {
    setElastic({ tx: 0, ty: 0, sx: 1, sy: 1 });
    setMouseOffset({ x: 0, y: 0 });
    setHovered(false);
  }, []);

  useEffect(() => {
    const target = mouseContainer?.current || ref.current;
    if (!target) return;
    target.addEventListener('mousemove', onMove);
    target.addEventListener('mouseleave', onLeave);
    return () => {
      target.removeEventListener('mousemove', onMove);
      target.removeEventListener('mouseleave', onLeave);
    };
  }, [mouseContainer, onMove, onLeave]);

  const isFirefox = typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('firefox');
  const rimAngle = 132 + mouseOffset.x * 0.9;

  return (
    <div
      ref={ref}
      className={`cl-native-glass cl-native-glass--${shape} ${hovered ? 'is-hovered' : ''} ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={onLeave}
      style={{
        ...style,
        borderRadius: `${cornerRadius}px`,
        padding,
        transform: `translate3d(${elastic.tx.toFixed(2)}px, ${elastic.ty.toFixed(2)}px, 0) scaleX(${elastic.sx.toFixed(4)}) scaleY(${elastic.sy.toFixed(4)})`,
      }}
    >
      {/* Clean SDF optical displacement filter aligned 1:1 with the glass box */}
      {mapUrl && (
        <svg
          className="cl-native-glass-svg"
          width={size.width}
          height={size.height}
          style={{ position: 'absolute', inset: 0, width: size.width, height: size.height, pointerEvents: 'none' }}
          aria-hidden="true"
        >
          <defs>
            <filter
              id={filterId}
              x="0%"
              y="0%"
              width="100%"
              height="100%"
              filterUnits="objectBoundingBox"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={mapUrl}
                x="0"
                y="0"
                width={size.width}
                height={size.height}
                preserveAspectRatio="none"
                result="MAP"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="MAP"
                scale={displacementScale - aberration * 2}
                xChannelSelector="R"
                yChannelSelector="G"
                result="R_DISP"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="MAP"
                scale={displacementScale}
                xChannelSelector="R"
                yChannelSelector="G"
                result="G_DISP"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="MAP"
                scale={displacementScale + aberration * 2.5}
                xChannelSelector="R"
                yChannelSelector="G"
                result="B_DISP"
              />
              <feColorMatrix in="R_DISP" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="R_CH" />
              <feColorMatrix in="G_DISP" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="G_CH" />
              <feColorMatrix in="B_DISP" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="B_CH" />
              <feBlend in="R_CH" in2="G_CH" mode="screen" result="RG_CH" />
              <feBlend in="RG_CH" in2="B_CH" mode="screen" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Optical backdrop refraction layer */}
      <span
        className="cl-native-glass-backdrop"
        aria-hidden="true"
        style={{
          borderRadius: `${cornerRadius}px`,
          backdropFilter: isFirefox
            ? `blur(${blurPx}px) saturate(${saturation}%)`
            : `url(#${filterId}) blur(${blurPx}px) saturate(${saturation}%)`,
          WebkitBackdropFilter: `blur(${blurPx}px) saturate(${saturation}%)`,
        }}
      />

      {/* Dynamic light-tracking specular rim */}
      <span
        className="cl-native-glass-rim"
        aria-hidden="true"
        style={{
          borderRadius: `${cornerRadius}px`,
          background: `linear-gradient(${rimAngle}deg, rgba(255,255,255,0.98) 0%, rgba(10,93,254,0.22) 38%, rgba(56,189,248,0.28) 64%, rgba(255,255,255,0.92) 100%)`,
        }}
      />

      {/* Specular curved top highlight */}
      <span className="cl-native-glass-glint" aria-hidden="true" />

      {/* Content */}
      <div className="cl-native-glass-content">{children}</div>
    </div>
  );
}
