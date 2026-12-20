export interface RenderDeviceProfile {
  isSoftwareGl: boolean;
  isCompactMobile: boolean;
  isLowSpec: boolean;
}

let cachedProfile: RenderDeviceProfile | null = null;

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function detectCompactMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const minScreenSide = Math.min(window.innerWidth || 1024, window.innerHeight || 768);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMemory = typeof deviceMemory === 'number' && deviceMemory > 0 && deviceMemory <= 4;
  return mobileUa || (coarsePointer && minScreenSide < 900) || (minScreenSide < 640 && lowMemory);
}

export function getRenderDeviceProfile(): RenderDeviceProfile {
  if (cachedProfile) return cachedProfile;
  const isSoftwareGl = detectSoftwareWebGL();
  const isCompactMobile = detectCompactMobileDevice();
  const deviceMemory =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const lowMem = typeof deviceMemory === 'number' && deviceMemory > 0 && deviceMemory <= 4;
  cachedProfile = {
    isSoftwareGl,
    isCompactMobile,
    isLowSpec: isSoftwareGl || isCompactMobile || lowMem,
  };
  return cachedProfile;
}
