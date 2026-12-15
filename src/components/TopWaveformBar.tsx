import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Crosshair,
  FolderOpen,
  History,
  LocateFixed,
  Moon,
  Music2,
  Pause,
  Play,
  Repeat,
  Square,
  Sun,
  Trash2,
} from 'lucide-react';
import type { WaveformData } from '../audio/AudioEngine';
import { MAX_AUDIO_HISTORY, type AudioHistorySummary } from '../storage/audioDb';
import type { ThemeMode } from '../storage/settingsStore';

export type CursorMode = 'OFF' | 'A' | 'B';

interface TopWaveformBarProps {
  theme: ThemeMode;
  onThemeToggle: () => void;
  fileName: string | null;
  currentTrackId: string | null;
  audioHistory: AudioHistorySummary[];
  onSelectHistoryTrack: (id: string) => void;
  onDeleteHistoryTrack: (id: string) => void;
  loadingStatus: string | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onImportFile: (file: File) => void;
  transpositionBanner: string;
  onOpenTransposition: () => void;
  waveform: WaveformData | null;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  abA: number;
  abB: number;
  abLoopEnabled: boolean;
  onPlayPause: () => void;
  onStop: () => void;
  onSeek: (timeSec: number) => void;
  onAbChange: (a: number, b: number) => void;
  onAbLoopToggle: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 50;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const totalSec = Math.floor(sec);
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  return `${mins}:${remSec < 10 ? '0' : ''}${remSec}`;
}

function formatSizeShort(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export const TopWaveformBar: React.FC<TopWaveformBarProps> = ({
  theme,
  onThemeToggle,
  fileName,
  currentTrackId,
  audioHistory,
  onSelectHistoryTrack,
  onDeleteHistoryTrack,
  loadingStatus,
  errorMessage,
  onDismissError,
  onImportFile,
  transpositionBanner,
  onOpenTransposition,
  waveform,
  duration,
  currentTime,
  isPlaying,
  abA,
  abB,
  abLoopEnabled,
  onPlayPause,
  onStop,
  onSeek,
  onAbChange,
  onAbLoopToggle,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const historyPopoverRef = useRef<HTMLDivElement | null>(null);
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [cursorMode, setCursorMode] = useState<CursorMode>('OFF');
  const [viewStart, setViewStart] = useState(0);
  const [viewEnd, setViewEnd] = useState(0);
  const [autoFollow, setAutoFollow] = useState(true);
  const [canvasTick, setCanvasTick] = useState(0);

  // Refs for gesture tracking without stale closures
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    initialDist: number;
    initialSpan: number;
    anchorTime: number;
    anchorRatio: number;
  } | null>(null);
  const dragModeRef = useRef<'none' | 'seek' | 'A' | 'B'>('none');
  const minimapDragRef = useRef<{
    active: boolean;
    pointerOffsetRatio: number;
  }>({ active: false, pointerOffsetRatio: 0 });

  const effectiveDuration = duration > 0 ? duration : 0;
  const effectiveViewStart = effectiveDuration > 0 ? clamp(viewStart, 0, effectiveDuration) : 0;
  const effectiveViewEnd =
    effectiveDuration > 0
      ? clamp(viewEnd > effectiveViewStart ? viewEnd : effectiveDuration, effectiveViewStart + 0.01, effectiveDuration)
      : 0;
  const viewSpan = Math.max(0.01, effectiveViewEnd - effectiveViewStart);
  const currentZoom = effectiveDuration > 0 ? effectiveDuration / viewSpan : 1;

  // Close history popover when clicking outside
  useEffect(() => {
    if (!historyOpen) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (historyPopoverRef.current && !historyPopoverRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [historyOpen]);

  // Reset viewport when track duration changes (new track loaded or cleared)
  useEffect(() => {
    setViewStart(0);
    setViewEnd(duration > 0 ? duration : 0);
    setAutoFollow(true);
  }, [duration, waveform]);

  // Auto-follow playhead during playback when zoomed in
  useEffect(() => {
    if (!isPlaying || !autoFollow || effectiveDuration <= 0) return;
    if (currentZoom <= 1.01) return;

    const span = effectiveViewEnd - effectiveViewStart;
    if (currentTime > effectiveViewEnd || currentTime < effectiveViewStart) {
      const nextStart = clamp(currentTime - span * 0.06, 0, Math.max(0, effectiveDuration - span));
      setViewStart(nextStart);
      setViewEnd(Math.min(effectiveDuration, nextStart + span));
    }
  }, [currentTime, isPlaying, autoFollow, effectiveDuration, effectiveViewStart, effectiveViewEnd, currentZoom]);

  // ResizeObserver for crisp HiDPI rendering on window resize / orientation change
  useEffect(() => {
    const observers: ResizeObserver[] = [];
    const observe = (el: HTMLCanvasElement | null) => {
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => setCanvasTick((t) => t + 1));
      ro.observe(el);
      observers.push(ro);
    };
    observe(mainCanvasRef.current);
    observe(minimapCanvasRef.current);
    return () => observers.forEach((ro) => ro.disconnect());
  }, []);

  const zoomAround = useCallback(
    (anchorRatio: number, newZoomRaw: number) => {
      if (effectiveDuration <= 0) return;
      const newZoom = clamp(newZoomRaw, MIN_ZOOM, MAX_ZOOM);
      const newSpan = effectiveDuration / newZoom;
      const anchorTime = effectiveViewStart + clamp(anchorRatio, 0, 1) * (effectiveViewEnd - effectiveViewStart);
      let nextStart = anchorTime - clamp(anchorRatio, 0, 1) * newSpan;
      nextStart = clamp(nextStart, 0, Math.max(0, effectiveDuration - newSpan));
      const nextEnd = Math.min(effectiveDuration, nextStart + newSpan);
      setViewStart(nextStart);
      setViewEnd(nextEnd);
    },
    [effectiveDuration, effectiveViewStart, effectiveViewEnd]
  );

  // Desktop Ctrl + Wheel zoom on Main Waveform
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || effectiveDuration <= 0) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const ratio = rect.width > 0 ? clamp((e.clientX - rect.left) / rect.width, 0, 1) : 0.5;
      const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
      zoomAround(ratio, currentZoom * factor);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [effectiveDuration, currentZoom, zoomAround]);

  // Draw Main Waveform Canvas (Peak + RMS, A/B lines, Playhead)
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;

    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue('--wave-bg').trim() || '#081529';
    const grid = styles.getPropertyValue('--wave-grid').trim() || 'rgba(148,197,255,0.08)';
    const peakColor = styles.getPropertyValue('--wave-peak').trim() || '#23618c';
    const rmsColor = styles.getPropertyValue('--wave-rms').trim() || '#38bdf8';
    const playheadColor = styles.getPropertyValue('--wave-playhead').trim() || '#fb7185';
    const abFill = styles.getPropertyValue('--wave-ab-fill').trim() || 'rgba(56,189,248,0.14)';
    const colorA = styles.getPropertyValue('--wave-a').trim() || '#34d399';
    const colorB = styles.getPropertyValue('--wave-b').trim() || '#fbbf24';
    const mutedText = styles.getPropertyValue('--text-muted').trim() || '#6d8db8';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Center baseline
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (!waveform || effectiveDuration <= 0) {
      ctx.fillStyle = mutedText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 12px sans-serif';
      ctx.fillText('點擊上方「匯入音樂」載入練習曲目', w / 2, midY - 9);
      ctx.font = '500 10.5px sans-serif';
      ctx.fillText('支援 MP3 / WAV / M4A / OGG / FLAC 等格式', w / 2, midY + 10);
      return;
    }

    const timeToX = (t: number) => ((t - effectiveViewStart) / viewSpan) * w;

    // 1. A-B Shaded Region
    const ax = timeToX(abA);
    const bx = timeToX(abB);
    const regionLeft = Math.max(0, Math.min(w, Math.min(ax, bx)));
    const regionRight = Math.max(0, Math.min(w, Math.max(ax, bx)));
    if (regionRight > regionLeft) {
      ctx.fillStyle = abFill;
      ctx.fillRect(regionLeft, 0, regionRight - regionLeft, h);
    }

    // 2. Dual-layer Waveform (Outer Peak + Inner RMS)
    const layer = waveform.highRes;
    const totalBuckets = layer.length;
    const startBucketF = (effectiveViewStart / effectiveDuration) * totalBuckets;
    const endBucketF = (effectiveViewEnd / effectiveDuration) * totalBuckets;
    const bucketsPerPx = (endBucketF - startBucketF) / w;
    const maxAmpH = h * 0.44;

    const pixelCount = Math.ceil(w);
    const peakArr = new Float32Array(pixelCount);
    const rmsArr = new Float32Array(pixelCount);

    for (let px = 0; px < pixelCount; px++) {
      const bStart = Math.max(0, Math.floor(startBucketF + px * bucketsPerPx));
      const bEnd = Math.min(totalBuckets, Math.max(bStart + 1, Math.ceil(startBucketF + (px + 1) * bucketsPerPx)));
      let pMax = 0;
      let rSum = 0;
      let count = 0;
      for (let b = bStart; b < bEnd; b++) {
        if (layer.peaks[b] > pMax) pMax = layer.peaks[b];
        rSum += layer.rms[b];
        count++;
      }
      peakArr[px] = pMax;
      rmsArr[px] = count > 0 ? rSum / count : 0;
    }

    // Peak outer fill
    ctx.fillStyle = peakColor;
    for (let px = 0; px < pixelCount; px++) {
      const ph = Math.max(1, peakArr[px] * maxAmpH);
      ctx.fillRect(px, midY - ph, 1, ph * 2);
    }

    // RMS inner fill
    ctx.fillStyle = rmsColor;
    for (let px = 0; px < pixelCount; px++) {
      const rh = Math.max(0.8, rmsArr[px] * maxAmpH);
      ctx.fillRect(px, midY - rh, 1, rh * 2);
    }

    // 3. A & B Vertical Lines + Labels
    const drawMarker = (x: number, label: 'A' | 'B', color: string, highlighted: boolean) => {
      if (x < -12 || x > w + 12) return;
      const clampedX = clamp(x, 1, w - 1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = highlighted ? 2.5 : 1.5;
      if (!highlighted && cursorMode === 'OFF') {
        ctx.setLineDash([4, 3]);
      }
      ctx.beginPath();
      ctx.moveTo(clampedX, 0);
      ctx.lineTo(clampedX, h);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tag pill at bottom (A) or top-right? Put A & B tags cleanly at bottom corners
      const pillW = 16;
      const pillH = 14;
      const pillX = clamp(clampedX - pillW / 2, 1, w - pillW - 1);
      const pillY = h - pillH - 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 3);
      ctx.fill();

      ctx.fillStyle = '#04101d';
      ctx.font = '800 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
      ctx.restore();
    };

    drawMarker(ax, 'A', colorA, cursorMode === 'A');
    drawMarker(bx, 'B', colorB, cursorMode === 'B');

    // 4. Playhead Line
    const px = timeToX(currentTime);
    if (px >= -4 && px <= w + 4) {
      const cx = clamp(px, 1, w - 1);
      ctx.strokeStyle = playheadColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();

      // Top pointer triangle
      ctx.fillStyle = playheadColor;
      ctx.beginPath();
      ctx.moveTo(cx - 5, 0);
      ctx.lineTo(cx + 5, 0);
      ctx.lineTo(cx, 7);
      ctx.closePath();
      ctx.fill();
    }
  }, [
    waveform,
    effectiveDuration,
    effectiveViewStart,
    effectiveViewEnd,
    viewSpan,
    currentTime,
    abA,
    abB,
    cursorMode,
    theme,
    canvasTick,
  ]);

  // Draw Minimap Scrollbar Canvas (0%–100% overview, A-B block, playhead, strict Viewport Box)
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;

    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue('--minimap-bg').trim() || '#0a1830';
    const miniWave = styles.getPropertyValue('--minimap-wave').trim() || '#29507a';
    const abFill = styles.getPropertyValue('--wave-ab-fill').trim() || 'rgba(56,189,248,0.16)';
    const colorA = styles.getPropertyValue('--wave-a').trim() || '#34d399';
    const colorB = styles.getPropertyValue('--wave-b').trim() || '#fbbf24';
    const playheadColor = styles.getPropertyValue('--wave-playhead').trim() || '#fb7185';
    const vpFill = styles.getPropertyValue('--minimap-viewport').trim() || 'rgba(56,189,248,0.2)';
    const vpBorder = styles.getPropertyValue('--minimap-viewport-border').trim() || '#38bdf8';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (!waveform || effectiveDuration <= 0) return;

    const tToX = (t: number) => (t / effectiveDuration) * w;

    // Mini overview waveform
    const ov = waveform.overview;
    ctx.fillStyle = miniWave;
    const stepX = w / ov.length;
    for (let i = 0; i < ov.length; i++) {
      const amp = Math.max(1, ov.peaks[i] * (h * 0.4));
      ctx.fillRect(i * stepX, midY - amp, Math.max(1, stepX), amp * 2);
    }

    // A-B region block
    const ax = tToX(abA);
    const bx = tToX(abB);
    if (bx > ax) {
      ctx.fillStyle = abFill;
      ctx.fillRect(ax, 0, bx - ax, h);
    }
    ctx.fillStyle = colorA;
    ctx.fillRect(clamp(ax, 0, w - 1.5), 0, 1.5, h);
    ctx.fillStyle = colorB;
    ctx.fillRect(clamp(bx, 0, w - 1.5), 0, 1.5, h);

    // Highlighted Viewport Box strictly aligned to [effectiveViewStart, effectiveViewEnd]
    const vpLeft = tToX(effectiveViewStart);
    const vpRight = tToX(effectiveViewEnd);
    const vpW = Math.max(6, vpRight - vpLeft);
    const drawVpLeft = clamp(vpLeft, 0, w - vpW);

    ctx.fillStyle = vpFill;
    ctx.fillRect(drawVpLeft, 1, vpW, h - 2);
    ctx.strokeStyle = vpBorder;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(drawVpLeft + 0.75, 1, Math.max(2, vpW - 1.5), h - 2);

    // Playhead thin vertical line
    const px = tToX(currentTime);
    ctx.fillStyle = playheadColor;
    ctx.fillRect(clamp(px - 0.75, 0, w - 1.5), 0, 1.5, h);
  }, [
    waveform,
    effectiveDuration,
    effectiveViewStart,
    effectiveViewEnd,
    currentTime,
    abA,
    abB,
    theme,
    canvasTick,
  ]);

  // Main Waveform Pointer Interaction (Pinch Zoom + Seek / AB Marker Drag)
  const clientXToMainTime = (clientX: number): number => {
    const canvas = mainCanvasRef.current;
    if (!canvas || effectiveDuration <= 0) return 0;
    const rect = canvas.getBoundingClientRect();
    const ratio = rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0;
    return clamp(effectiveViewStart + ratio * viewSpan, 0, effectiveDuration);
  };

  const applyMarkerMove = (activeMarker: 'A' | 'B', targetTime: number) => {
    if (activeMarker === 'A') {
      if (targetTime > abB) {
        onAbChange(abB, targetTime);
        dragModeRef.current = 'B';
        setCursorMode('B');
      } else {
        onAbChange(targetTime, abB);
      }
    } else {
      if (targetTime < abA) {
        onAbChange(targetTime, abA);
        dragModeRef.current = 'A';
        setCursorMode('A');
      } else {
        onAbChange(abA, targetTime);
      }
    }
  };

  const handleMainPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (effectiveDuration <= 0) return;
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      // Begin 2-finger pinch zoom
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const rect = canvas.getBoundingClientRect();
      const anchorRatio = rect.width > 0 ? clamp((midX - rect.left) / rect.width, 0, 1) : 0.5;
      const anchorTime = effectiveViewStart + anchorRatio * viewSpan;
      pinchStateRef.current = {
        initialDist: dist,
        initialSpan: viewSpan,
        anchorTime,
        anchorRatio,
      };
      dragModeRef.current = 'none';
      return;
    }

    if (activePointersRef.current.size === 1) {
      const t = clientXToMainTime(e.clientX);
      if (cursorMode === 'OFF') {
        if (abLoopEnabled && (t < abA || t > abB)) {
          dragModeRef.current = 'none';
          return;
        }
        dragModeRef.current = 'seek';
        onSeek(t);
      } else if (cursorMode === 'A') {
        dragModeRef.current = 'A';
        applyMarkerMove('A', t);
      } else {
        dragModeRef.current = 'B';
        applyMarkerMove('B', t);
      }
    }
  };

  const handleMainPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePointersRef.current.has(e.pointerId) || effectiveDuration <= 0) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const scale = curDist / pinchStateRef.current.initialDist;
      const minSpan = effectiveDuration / MAX_ZOOM;
      const newSpan = clamp(pinchStateRef.current.initialSpan / scale, minSpan, effectiveDuration);
      const nextStart = clamp(
        pinchStateRef.current.anchorTime - pinchStateRef.current.anchorRatio * newSpan,
        0,
        Math.max(0, effectiveDuration - newSpan)
      );
      setViewStart(nextStart);
      setViewEnd(Math.min(effectiveDuration, nextStart + newSpan));
      return;
    }

    if (activePointersRef.current.size === 1 && dragModeRef.current !== 'none') {
      const t = clientXToMainTime(e.clientX);
      if (dragModeRef.current === 'seek') {
        onSeek(abLoopEnabled ? clamp(t, abA, abB) : t);
      } else {
        applyMarkerMove(dragModeRef.current, t);
      }
    }
  };

  const handleMainPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      dragModeRef.current = 'none';
    }
  };

  // Minimap Pointer Interaction (Drag Viewport Box smoothly, pause auto-follow when viewing elsewhere)
  const panMinimapToRatio = (pointerRatio: number, offsetRatio: number) => {
    if (effectiveDuration <= 0) return;
    const spanRatio = viewSpan / effectiveDuration;
    const startRatio = clamp(pointerRatio - offsetRatio, 0, Math.max(0, 1 - spanRatio));
    const nextStart = startRatio * effectiveDuration;
    const nextEnd = Math.min(effectiveDuration, nextStart + viewSpan);
    setViewStart(nextStart);
    setViewEnd(nextEnd);

    // Pause auto-follow if user panned away from playhead
    if (currentTime < nextStart || currentTime > nextEnd) {
      setAutoFollow(false);
    }
  };

  const handleMinimapPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (effectiveDuration <= 0) return;
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);

    const rect = canvas.getBoundingClientRect();
    const pointerRatio = rect.width > 0 ? clamp((e.clientX - rect.left) / rect.width, 0, 1) : 0;
    const vpStartRatio = effectiveViewStart / effectiveDuration;
    const vpEndRatio = effectiveViewEnd / effectiveDuration;
    const spanRatio = vpEndRatio - vpStartRatio;

    if (pointerRatio >= vpStartRatio && pointerRatio <= vpEndRatio) {
      // Grabbed inside viewport box -> preserve grab offset
      minimapDragRef.current = {
        active: true,
        pointerOffsetRatio: pointerRatio - vpStartRatio,
      };
    } else {
      // Clicked outside viewport box -> center box at pointer
      minimapDragRef.current = {
        active: true,
        pointerOffsetRatio: spanRatio / 2,
      };
      panMinimapToRatio(pointerRatio, spanRatio / 2);
    }
  };

  const handleMinimapPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!minimapDragRef.current.active || effectiveDuration <= 0) return;
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pointerRatio = rect.width > 0 ? clamp((e.clientX - rect.left) / rect.width, 0, 1) : 0;
    panMinimapToRatio(pointerRatio, minimapDragRef.current.pointerOffsetRatio);
  };

  const handleMinimapPointerUp = () => {
    minimapDragRef.current.active = false;
  };

  const handleReturnToPlayhead = () => {
    if (effectiveDuration <= 0) return;
    const span = viewSpan;
    const nextStart = clamp(currentTime - span * 0.15, 0, Math.max(0, effectiveDuration - span));
    setViewStart(nextStart);
    setViewEnd(Math.min(effectiveDuration, nextStart + span));
    setAutoFollow(true);
  };

  const cycleCursorMode = () => {
    setCursorMode((prev) => (prev === 'OFF' ? 'A' : prev === 'A' ? 'B' : 'OFF'));
  };

  const handleSetMarkerToCurrentTime = () => {
    if (cursorMode === 'OFF' || effectiveDuration <= 0) return;
    if (cursorMode === 'A') {
      if (currentTime > abB) {
        onAbChange(abB, currentTime);
      } else {
        onAbChange(currentTime, abB);
      }
    } else {
      if (currentTime < abA) {
        onAbChange(currentTime, abA);
      } else {
        onAbChange(abA, currentTime);
      }
    }
  };

  const playheadOutOfView =
    effectiveDuration > 0 &&
    currentZoom > 1.05 &&
    (currentTime < effectiveViewStart || currentTime > effectiveViewEnd);

  return (
    <header
      className="shrink-0 border-b safe-top z-20"
      style={{
        backgroundColor: 'var(--bg-header)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="max-w-2xl mx-auto w-full px-2.5 pt-1.5 pb-2 flex flex-col gap-1.5">
        {/* Row 1: Minimal Header Bar */}
        <div className="relative flex items-center justify-between gap-1.5" ref={historyPopoverRef}>
          <div className="flex items-center gap-1.5 shrink-0">
            <Music2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <span className="text-sm font-extrabold tracking-tight">樂器練習</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.wma,.ape,.avi"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportFile(file);
                e.target.value = '';
              }
            }}
          />

          <div className="flex-1 min-w-0 max-w-[260px] flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors active:scale-98"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title={fileName ?? '匯入本機音訊檔案'}
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <span className="truncate">{fileName ?? '匯入音樂'}</span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryOpen((o) => !o)}
              className="relative w-8 h-8 shrink-0 rounded-lg border flex items-center justify-center transition-colors active:scale-95"
              style={{
                backgroundColor: historyOpen ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                borderColor: historyOpen ? 'var(--accent)' : 'var(--border-subtle)',
                color: historyOpen ? 'var(--accent)' : 'var(--text-primary)',
              }}
              aria-label={`最近匯入紀錄（${audioHistory.length} 筆）`}
              aria-expanded={historyOpen}
              title={`最近匯入紀錄（最多 ${MAX_AUDIO_HISTORY} 筆）`}
            >
              <History className="w-4 h-4" />
              {audioHistory.length > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-0.5 rounded-full text-[9px] font-extrabold flex items-center justify-center leading-none"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {audioHistory.length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onThemeToggle}
            className="w-8 h-8 shrink-0 rounded-lg border flex items-center justify-center transition-colors active:scale-95"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            aria-label={theme === 'light' ? '切換至黑夜藍模式' : '切換至白天模式'}
            title={theme === 'light' ? '切換至黑夜藍模式' : '切換至白天模式'}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {/* Recent Audio History Popover */}
          {historyOpen && (
            <div
              className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border shadow-xl z-40 overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div
                className="flex items-center justify-between px-3 py-2 border-b"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  最近匯入的樂曲（{audioHistory.length}/{MAX_AUDIO_HISTORY}）
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  + 匯入新檔
                </button>
              </div>

              {audioHistory.length === 0 ? (
                <div
                  className="px-3 py-5 text-center text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  尚無歷史紀錄，點擊上方「匯入音樂」載入曲目後將自動保存最近 {MAX_AUDIO_HISTORY} 筆。
                </div>
              ) : (
                <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {audioHistory.map((item) => {
                    const isCurrent = item.id === currentTrackId;
                    return (
                      <li
                        key={item.id}
                        className="flex items-center gap-1.5 px-2.5 py-1.5"
                        style={{
                          backgroundColor: isCurrent ? 'var(--accent-soft)' : 'transparent',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryOpen(false);
                            onSelectHistoryTrack(item.id);
                          }}
                          className="flex-1 min-w-0 text-left flex flex-col py-0.5"
                        >
                          <span
                            className="text-xs font-bold truncate"
                            style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                          >
                            {item.fileName}
                          </span>
                          <span
                            className="text-[10px] tabular-nums"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {formatSizeShort(item.size)}
                            {isCurrent ? ' · 目前載入' : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteHistoryTrack(item.id);
                          }}
                          className="w-7 h-7 shrink-0 rounded-md flex items-center justify-center opacity-70 hover:opacity-100 active:scale-95"
                          style={{ color: 'var(--danger)' }}
                          aria-label={`從歷史移除 ${item.fileName}`}
                          title="移除此筆紀錄"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Row 2: 1-Line Transposition Status Banner (Clicks to Tab 3) */}
        <button
          type="button"
          onClick={onOpenTransposition}
          className="w-full flex items-center justify-between gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors active:scale-99"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--accent)',
          }}
        >
          <span className="truncate text-left">{transpositionBanner}</span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-80" />
        </button>

        {/* Loading or Error Banner (if active) */}
        {loadingStatus && (
          <div
            className="text-[11px] font-semibold px-2.5 py-1 rounded-md border flex items-center gap-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
            <span className="truncate">{loadingStatus}</span>
          </div>
        )}
        {errorMessage && (
          <div
            className="text-[11px] font-semibold px-2.5 py-1 rounded-md border flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
            }}
          >
            <span className="line-clamp-2">{errorMessage}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="shrink-0 underline text-[10px] font-bold"
            >
              關閉
            </button>
          </div>
        )}

        {/* Row 3: Main Dual-Layer Waveform Canvas */}
        <div
          className="relative w-full h-[74px] sm:h-[86px] rounded-lg border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <canvas
            ref={mainCanvasRef}
            onPointerDown={handleMainPointerDown}
            onPointerMove={handleMainPointerMove}
            onPointerUp={handleMainPointerUp}
            onPointerCancel={handleMainPointerUp}
            className="w-full h-full block touch-none cursor-crosshair"
          />

          {/* Zoom badge (click to reset to 1x) */}
          {currentZoom > 1.05 && (
            <button
              type="button"
              onClick={() => {
                setViewStart(0);
                setViewEnd(effectiveDuration);
                setAutoFollow(true);
              }}
              className="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
              title="點擊恢復 1x 全景"
            >
              {currentZoom.toFixed(1)}x
            </button>
          )}

          {/* Return to Playhead floating button when auto-follow is paused or playhead is off-screen */}
          {(!autoFollow || playheadOutOfView) && currentZoom > 1.05 && (
            <button
              type="button"
              onClick={handleReturnToPlayhead}
              className="absolute top-1 right-1 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-sm border"
              style={{
                backgroundColor: 'var(--accent)',
                borderColor: 'var(--accent)',
                color: 'var(--accent-text)',
              }}
            >
              <LocateFixed className="w-3 h-3" />
              <span>回到播放頭</span>
            </button>
          )}
        </div>

        {/* Row 4: Minimap Scrollbar (0%–100% panoramic alignment) */}
        <div
          className="relative w-full h-[22px] rounded-md border overflow-hidden"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <canvas
            ref={minimapCanvasRef}
            onPointerDown={handleMinimapPointerDown}
            onPointerMove={handleMinimapPointerMove}
            onPointerUp={handleMinimapPointerUp}
            onPointerCancel={handleMinimapPointerUp}
            className="w-full h-full block touch-none cursor-ew-resize"
          />
        </div>

        {/* Row 5: Playback & AB Control Bar */}
        <div className="flex items-center justify-between gap-1.5">
          {/* Play/Pause & Stop */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!waveform}
              onClick={onPlayPause}
              className="h-8 px-3 rounded-lg font-bold text-xs flex items-center gap-1 border disabled:opacity-40 active:scale-95 transition-transform"
              style={{
                backgroundColor: 'var(--accent)',
                borderColor: 'var(--accent)',
                color: 'var(--accent-text)',
              }}
              aria-label={isPlaying ? '暫停' : '播放'}
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span className="hidden sm:inline">{isPlaying ? '暫停' : '播放'}</span>
            </button>

            <button
              type="button"
              disabled={!waveform}
              onClick={onStop}
              className="w-8 h-8 rounded-lg flex items-center justify-center border disabled:opacity-40 active:scale-95 transition-transform"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="停止播放"
              title="停止（AB循環時回 A 點，否則回 0:00）"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>

          {/* Time readout */}
          <div
            className="text-[11px] font-bold tabular-nums leading-tight text-center min-w-[72px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <div style={{ color: 'var(--text-primary)' }}>
              {formatTime(currentTime)}
              <span style={{ color: 'var(--text-muted)' }}> / {formatTime(effectiveDuration)}</span>
            </div>
            {waveform && (
              <div className="text-[9.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                A {formatTime(abA)}–B {formatTime(abB)}
              </div>
            )}
          </div>

          {/* Cursor Cycle (OFF/A/B) + Set Current Time + AB Loop */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!waveform}
              onClick={cycleCursorMode}
              className="h-8 px-2 rounded-lg text-[11px] font-extrabold border disabled:opacity-40 active:scale-95 transition-colors flex items-center gap-1"
              style={{
                backgroundColor:
                  cursorMode === 'A'
                    ? 'rgba(16, 185, 129, 0.2)'
                    : cursorMode === 'B'
                      ? 'rgba(245, 158, 11, 0.22)'
                      : 'var(--bg-elevated)',
                borderColor:
                  cursorMode === 'A'
                    ? 'var(--wave-a)'
                    : cursorMode === 'B'
                      ? 'var(--wave-b)'
                      : 'var(--border-subtle)',
                color:
                  cursorMode === 'A'
                    ? 'var(--wave-a)'
                    : cursorMode === 'B'
                      ? 'var(--wave-b)'
                      : 'var(--text-secondary)',
              }}
              title="切換游標模式：OFF（鎖定AB）→ A → B"
            >
              <span>{cursorMode === 'OFF' ? '游標OFF' : `游標 ${cursorMode}`}</span>
            </button>

            <button
              type="button"
              disabled={!waveform || cursorMode === 'OFF'}
              onClick={handleSetMarkerToCurrentTime}
              className="h-8 px-2 rounded-lg text-[11px] font-bold border disabled:opacity-35 active:scale-95 transition-colors flex items-center gap-1"
              style={{
                backgroundColor: cursorMode !== 'OFF' ? 'var(--bg-elevated)' : 'var(--bg-elevated)',
                borderColor: cursorMode !== 'OFF' ? 'var(--border-strong)' : 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title="設為目前播放時間"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>設為目前</span>
            </button>

            <button
              type="button"
              disabled={!waveform}
              onClick={onAbLoopToggle}
              className="h-8 px-2 rounded-lg text-[11px] font-extrabold border disabled:opacity-40 active:scale-95 transition-colors flex items-center gap-1"
              style={{
                backgroundColor: abLoopEnabled ? 'var(--accent)' : 'var(--bg-elevated)',
                borderColor: abLoopEnabled ? 'var(--accent)' : 'var(--border-subtle)',
                color: abLoopEnabled ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
              aria-pressed={abLoopEnabled}
              title="開啟或關閉 A-B 區間循環播放"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>AB</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
