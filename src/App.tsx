import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Gauge, SlidersHorizontal, Timer } from 'lucide-react';
import { AudioEngine, type WaveformData } from './audio/AudioEngine';
import { configureAudioSession } from './audio/iosAudioUnlock';
import { TabMetronome } from './components/TabMetronome';
import { TabPractice } from './components/TabPractice';
import { TabSettings, type ExportRequest } from './components/TabSettings';
import { TopWaveformBar } from './components/TopWaveformBar';
import { useWakeLock } from './hooks/useWakeLock';
import {
  calculateAutoSemitoneShift,
  formatTranspositionBanner,
  type KeyName,
} from './music/theory';
import {
  clearAllAudioTracks,
  deleteAudioTrack,
  listAudioHistory,
  loadAudioTrackById,
  loadLatestAudioTrack,
  saveAudioTrack,
  updateTrackMetadata,
  type AudioHistorySummary,
} from './storage/audioDb';
import {
  clearStoredSettings,
  getDefaultSettings,
  loadSettings,
  saveSettings,
  type ActiveTab,
  type AppSettings,
} from './storage/settingsStore';

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  // Audio playback runtime state
  const engineRef = useRef<AudioEngine | null>(null);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [dronePlaying, setDronePlaying] = useState(false);
  const [metronomeRunning, setMetronomeRunning] = useState(false);

  // Track metadata & 5-track history status
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [audioHistory, setAudioHistory] = useState<AudioHistorySummary[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const getEngine = useCallback((): AudioEngine => {
    if (!engineRef.current) {
      engineRef.current = new AudioEngine();
    }
    return engineRef.current;
  }, []);

  // Wake Lock active whenever Music, Drone, or Metronome is active
  useWakeLock(musicPlaying || dronePlaying || metronomeRunning);

  // Persist settings immediately on any change
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Apply theme to document root + mobile status bar theme-color synchronously before child canvas effects
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', settings.theme === 'light' ? '#ffffff' : '#091529');
    }
  }, [settings.theme]);

  // Configure iOS audioSession early + wire AudioEngine callbacks & restore cached track
  useEffect(() => {
    configureAudioSession();
    const engine = getEngine();
    engine.setCallbacks({
      onPosition: (timeSec) => setCurrentTime(timeSec),
      onMusicPlayState: (playing) => setMusicPlaying(playing),
    });

    let cancelled = false;
    (async () => {
      const historyList = await listAudioHistory();
      if (cancelled) return;
      setAudioHistory(historyList);

      const cached = await loadLatestAudioTrack();
      if (cancelled || !cached) return;
      try {
        setLoadingStatus('正在還原上次匯入的音訊...');
        const { waveform: wf } = await engine.loadAudioBlob(
          cached.blob,
          cached.fileName,
          (msg) => {
            if (!cancelled) setLoadingStatus(msg);
          }
        );
        if (cancelled) return;
        setWaveform(wf);
        setDuration(wf.duration);
        setCurrentTrackId(cached.id);
        setFileName(cached.fileName);

        // Clamp restored A/B points (prefer per-track metadata, fall back to saved settings)
        setSettings((prev) => {
          const rawA = cached.abA ?? prev.abA;
          const rawB = cached.abB !== undefined ? cached.abB : prev.abB;
          const validA = Math.max(0, Math.min(wf.duration, rawA));
          const validB =
            rawB !== null && rawB > validA && rawB <= wf.duration ? rawB : wf.duration;
          return {
            ...prev,
            abA: validA,
            abB: validB,
            abLoopEnabled: cached.abLoopEnabled ?? prev.abLoopEnabled,
          };
        });
      } catch {
        // Silently ignore corrupted cached file
      } finally {
        if (!cancelled) setLoadingStatus(null);
      }
    })();

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, [getEngine]);

  // Sync SoundTouch & mixer parameters whenever settings change
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setSpeed(settings.speed);
    engine.setSemitones(settings.semitones);
    engine.setMusicVolume(settings.musicVolume);
    engine.setMusicMuted(settings.musicMuted);
  }, [settings.speed, settings.semitones, settings.musicVolume, settings.musicMuted]);

  // Sync AB loop bounds to AudioEngine
  const effectiveAbB = useMemo(() => {
    if (duration <= 0) return 0;
    if (settings.abB === null || settings.abB <= settings.abA || settings.abB > duration) {
      return duration;
    }
    return settings.abB;
  }, [duration, settings.abA, settings.abB]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || duration <= 0) return;
    engine.setLoop(settings.abLoopEnabled, settings.abA, effectiveAbB);
  }, [duration, settings.abLoopEnabled, settings.abA, effectiveAbB]);

  // Persist per-track AB loop points to IndexedDB history metadata
  useEffect(() => {
    if (!currentTrackId || duration <= 0) return;
    const timer = window.setTimeout(() => {
      void updateTrackMetadata(currentTrackId, {
        abA: settings.abA,
        abB: effectiveAbB,
        abLoopEnabled: settings.abLoopEnabled,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [currentTrackId, duration, settings.abA, effectiveAbB, settings.abLoopEnabled]);

  // Sync Drone parameters
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !dronePlaying) return;
    const drone = engine.getDrone();
    drone.setTone(settings.droneTone);
    drone.setPitch(settings.droneMidi, settings.a4CentsOffset);
    drone.setVolume(settings.droneVolume);
    drone.setMuted(settings.droneMuted);
  }, [
    dronePlaying,
    settings.droneTone,
    settings.droneMidi,
    settings.a4CentsOffset,
    settings.droneVolume,
    settings.droneMuted,
  ]);

  // Sync Metronome parameters
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !metronomeRunning) return;
    const metro = engine.getMetronome();
    metro.setBpm(settings.bpm);
    metro.setBeatsPerMeasure(settings.beatsPerMeasure);
    metro.setAccentFirstBeat(settings.accentFirstBeat);
    metro.setVolume(settings.metronomeVolume);
    metro.setMuted(settings.metronomeMuted);
  }, [
    metronomeRunning,
    settings.bpm,
    settings.beatsPerMeasure,
    settings.accentFirstBeat,
    settings.metronomeVolume,
    settings.metronomeMuted,
  ]);

  // --- Handlers ---
  const handleImportFile = useCallback(
    async (file: File) => {
      const engine = getEngine();
      engine.pause();
      setErrorMessage(null);
      setLoadingStatus(`正在讀取 ${file.name}...`);

      try {
        await engine.unlock();
        const { waveform: wf } = await engine.loadAudioBlob(file, file.name, (msg) =>
          setLoadingStatus(msg)
        );
        setWaveform(wf);
        setDuration(wf.duration);
        setCurrentTime(0);
        setFileName(file.name);

        setSettings((prev) => ({
          ...prev,
          abA: 0,
          abB: wf.duration,
          abLoopEnabled: false,
        }));

        const saveResult = await saveAudioTrack(file, file.name, {
          abA: 0,
          abB: wf.duration,
          abLoopEnabled: false,
        });
        setCurrentTrackId(saveResult.id);
        setAudioHistory(saveResult.history);
        if (!saveResult.saved && saveResult.error) {
          setErrorMessage(saveResult.error);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : '無法解碼此音訊檔案，請改用 MP3 / WAV / M4A / OGG / FLAC 等常見格式。';
        setErrorMessage(msg);
      } finally {
        setLoadingStatus(null);
      }
    },
    [getEngine]
  );

  const handleSelectHistoryTrack = useCallback(
    async (id: string) => {
      if (id === currentTrackId) return;
      const engine = getEngine();
      engine.pause();
      setErrorMessage(null);
      setLoadingStatus('正在從歷史紀錄載入音訊...');

      try {
        await engine.unlock();
        const record = await loadAudioTrackById(id);
        if (!record) {
          setErrorMessage('找不到該筆暫存音訊紀錄，可能已被清除。');
          setAudioHistory(await listAudioHistory());
          return;
        }

        const { waveform: wf } = await engine.loadAudioBlob(record.blob, record.fileName, (msg) =>
          setLoadingStatus(msg)
        );
        setWaveform(wf);
        setDuration(wf.duration);
        setCurrentTime(0);
        setCurrentTrackId(record.id);
        setFileName(record.fileName);

        const validA = Math.max(0, Math.min(wf.duration, record.abA ?? 0));
        const validB =
          record.abB !== null &&
          record.abB !== undefined &&
          record.abB > validA &&
          record.abB <= wf.duration
            ? record.abB
            : wf.duration;

        setSettings((prev) => ({
          ...prev,
          abA: validA,
          abB: validB,
          abLoopEnabled: record.abLoopEnabled ?? false,
        }));

        const updatedHistory = await updateTrackMetadata(record.id, { updatedAt: Date.now() });
        setAudioHistory(updatedHistory);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '無法載入歷史音訊檔案。';
        setErrorMessage(msg);
      } finally {
        setLoadingStatus(null);
      }
    },
    [currentTrackId, getEngine]
  );

  const handleDeleteHistoryTrack = useCallback(
    async (id: string) => {
      const updated = await deleteAudioTrack(id);
      setAudioHistory(updated);
      if (id === currentTrackId) {
        const engine = getEngine();
        engine.clearTrack();
        setWaveform(null);
        setDuration(0);
        setCurrentTime(0);
        setCurrentTrackId(null);
        setFileName(null);
        setSettings((prev) => ({ ...prev, abA: 0, abB: null, abLoopEnabled: false }));
      }
    },
    [currentTrackId, getEngine]
  );

  const handlePlayPause = useCallback(async () => {
    const engine = getEngine();
    if (musicPlaying) {
      engine.pause();
    } else {
      await engine.play();
    }
  }, [getEngine, musicPlaying]);

  const handleStop = useCallback(() => {
    const engine = getEngine();
    engine.stop();
  }, [getEngine]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      if (settings.abLoopEnabled && (timeSec < settings.abA || timeSec > effectiveAbB)) {
        return;
      }
      const engine = getEngine();
      engine.seek(timeSec);
    },
    [getEngine, settings.abLoopEnabled, settings.abA, effectiveAbB]
  );

  const handleAbChange = useCallback(
    (a: number, b: number) => {
      const clampedA = Math.max(0, Math.min(duration, Math.min(a, b)));
      const clampedB = Math.max(clampedA, Math.min(duration, Math.max(a, b)));
      setSettings((prev) => ({ ...prev, abA: clampedA, abB: clampedB }));
    },
    [duration]
  );

  const handleAbLoopToggle = useCallback(() => {
    setSettings((prev) => ({ ...prev, abLoopEnabled: !prev.abLoopEnabled }));
  }, []);

  const startDroneWithCurrentSettings = useCallback(
    async (midiOverride?: number) => {
      const engine = getEngine();
      await engine.unlock();
      const drone = engine.getDrone();
      drone.setTone(settings.droneTone);
      drone.setPitch(midiOverride ?? settings.droneMidi, settings.a4CentsOffset);
      drone.setVolume(settings.droneVolume);
      drone.setMuted(settings.droneMuted);
      drone.start();
      setDronePlaying(true);
    },
    [
      getEngine,
      settings.droneTone,
      settings.droneMidi,
      settings.a4CentsOffset,
      settings.droneVolume,
      settings.droneMuted,
    ]
  );

  const handleDroneToggle = useCallback(async () => {
    const engine = getEngine();
    if (dronePlaying) {
      engine.getDrone().stop();
      setDronePlaying(false);
    } else {
      await startDroneWithCurrentSettings();
    }
  }, [getEngine, dronePlaying, startDroneWithCurrentSettings]);

  const handleDroneMidiSelect = useCallback(
    async (midi: number) => {
      const clamped = Math.max(36, Math.min(96, midi));
      if (dronePlaying && settings.droneMidi === clamped) {
        getEngine().getDrone().stop();
        setDronePlaying(false);
        return;
      }
      setSettings((prev) => ({ ...prev, droneMidi: clamped }));
      await startDroneWithCurrentSettings(clamped);
    },
    [dronePlaying, settings.droneMidi, getEngine, startDroneWithCurrentSettings]
  );

  const handleDroneOctaveShift = useCallback((deltaOctaves: -1 | 1) => {
    setSettings((prev) => {
      const next = prev.droneMidi + deltaOctaves * 12;
      if (next < 36 || next > 96) return prev;
      return { ...prev, droneMidi: next };
    });
  }, []);

  const handleMetronomeToggle = useCallback(async () => {
    const engine = getEngine();
    if (metronomeRunning) {
      engine.getMetronome().stop();
      setMetronomeRunning(false);
    } else {
      await engine.unlock();
      const metro = engine.getMetronome();
      metro.setBpm(settings.bpm);
      metro.setBeatsPerMeasure(settings.beatsPerMeasure);
      metro.setAccentFirstBeat(settings.accentFirstBeat);
      metro.setVolume(settings.metronomeVolume);
      metro.setMuted(settings.metronomeMuted);
      metro.start();
      setMetronomeRunning(true);
    }
  }, [
    getEngine,
    metronomeRunning,
    settings.bpm,
    settings.beatsPerMeasure,
    settings.accentFirstBeat,
    settings.metronomeVolume,
    settings.metronomeMuted,
  ]);

  // Transposition key change handlers (auto-overwrite semitones when M is set)
  const handleScoreKeyChange = useCallback((newScoreKey: KeyName) => {
    setSettings((prev) => {
      const nextSemitones = prev.musicKey
        ? calculateAutoSemitoneShift(newScoreKey, prev.musicKey)
        : prev.semitones;
      return {
        ...prev,
        scoreKey: newScoreKey,
        semitones: nextSemitones,
      };
    });
  }, []);

  const handleMusicKeyChange = useCallback((newMusicKey: KeyName | null) => {
    setSettings((prev) => {
      const nextSemitones = newMusicKey
        ? calculateAutoSemitoneShift(prev.scoreKey, newMusicKey)
        : 0;
      return {
        ...prev,
        musicKey: newMusicKey,
        semitones: nextSemitones,
      };
    });
  }, []);

  const handleExportAudio = useCallback(
    async (req: ExportRequest, onProgress: (percent: number) => void) => {
      const engine = getEngine();
      const startSec = req.applyAbRange ? settings.abA : 0;
      const endSec = req.applyAbRange ? effectiveAbB : duration;
      const semitones = req.applyPitch ? settings.semitones : 0;
      const speedPercent = req.applySpeed ? settings.speed : 100;

      const blob = await engine.exportAudio({
        startSec,
        endSec,
        semitones,
        speedPercent,
        format: req.format,
        onProgress,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = req.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    },
    [getEngine, settings.abA, effectiveAbB, duration, settings.semitones, settings.speed]
  );

  const handleClearCachedAudio = useCallback(async () => {
    const engine = getEngine();
    engine.clearTrack();
    await clearAllAudioTracks();
    setWaveform(null);
    setDuration(0);
    setCurrentTime(0);
    setCurrentTrackId(null);
    setAudioHistory([]);
    setFileName(null);
    setSettings((prev) => ({ ...prev, abA: 0, abB: null, abLoopEnabled: false }));
  }, [getEngine]);

  const handleResetAllSettings = useCallback(() => {
    const engine = getEngine();
    if (dronePlaying) {
      engine.getDrone().stop();
      setDronePlaying(false);
    }
    if (metronomeRunning) {
      engine.getMetronome().stop();
      setMetronomeRunning(false);
    }
    clearStoredSettings();
    const defaults = getDefaultSettings();
    setSettings({
      ...defaults,
      abA: 0,
      abB: duration > 0 ? duration : null,
      activeTab: settings.activeTab,
    });
  }, [getEngine, dronePlaying, metronomeRunning, duration, settings.activeTab]);

  const transpositionBanner = useMemo(
    () =>
      formatTranspositionBanner({
        mode: settings.mode,
        scoreKey: settings.scoreKey,
        instrumentKey: settings.instrumentKey,
        musicKey: settings.musicKey,
        tongyinBase: settings.tongyinBase,
        semitones: settings.semitones,
      }),
    [
      settings.mode,
      settings.scoreKey,
      settings.instrumentKey,
      settings.musicKey,
      settings.tongyinBase,
      settings.semitones,
    ]
  );

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: boolean;
  }[] = [
    { id: 'practice', label: '練習播放', icon: Gauge, badge: dronePlaying },
    { id: 'metronome', label: '節拍器', icon: Timer, badge: metronomeRunning },
    { id: 'settings', label: '移調設定', icon: SlidersHorizontal },
  ];

  return (
    <div
      className="flex flex-col h-dvh w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Pinned Top Header + Waveform + Minimap + Playback/AB Bar */}
      <TopWaveformBar
        theme={settings.theme}
        onThemeToggle={() =>
          setSettings((prev) => ({
            ...prev,
            theme: prev.theme === 'light' ? 'midnight' : 'light',
          }))
        }
        fileName={fileName}
        currentTrackId={currentTrackId}
        audioHistory={audioHistory}
        onSelectHistoryTrack={handleSelectHistoryTrack}
        onDeleteHistoryTrack={handleDeleteHistoryTrack}
        loadingStatus={loadingStatus}
        errorMessage={errorMessage}
        onDismissError={() => setErrorMessage(null)}
        onImportFile={handleImportFile}
        transpositionBanner={transpositionBanner}
        onOpenTransposition={() => setSettings((prev) => ({ ...prev, activeTab: 'settings' }))}
        waveform={waveform}
        duration={duration}
        currentTime={currentTime}
        isPlaying={musicPlaying}
        abA={settings.abA}
        abB={effectiveAbB}
        abLoopEnabled={settings.abLoopEnabled}
        onPlayPause={handlePlayPause}
        onStop={handleStop}
        onSeek={handleSeek}
        onAbChange={handleAbChange}
        onAbLoopToggle={handleAbLoopToggle}
      />

      {/* Middle Tab Content Area */}
      <main className="flex-1 min-h-0 overflow-y-auto thin-scroll">
        {settings.activeTab === 'practice' && (
          <TabPractice
            mode={settings.mode}
            scoreKey={settings.scoreKey}
            speed={settings.speed}
            onSpeedChange={(speed) => setSettings((prev) => ({ ...prev, speed }))}
            dronePlaying={dronePlaying}
            onDroneToggle={handleDroneToggle}
            droneTone={settings.droneTone}
            onDroneToneChange={(droneTone) => setSettings((prev) => ({ ...prev, droneTone }))}
            droneMidi={settings.droneMidi}
            onDroneMidiSelect={handleDroneMidiSelect}
            onDroneOctaveShift={handleDroneOctaveShift}
            a4CentsOffset={settings.a4CentsOffset}
            onA4CentsChange={(a4CentsOffset) => setSettings((prev) => ({ ...prev, a4CentsOffset }))}
            musicVolume={settings.musicVolume}
            musicMuted={settings.musicMuted}
            onMusicVolumeChange={(musicVolume) =>
              setSettings((prev) => ({ ...prev, musicVolume, musicMuted: false }))
            }
            onMusicMuteToggle={() =>
              setSettings((prev) => ({ ...prev, musicMuted: !prev.musicMuted }))
            }
            droneVolume={settings.droneVolume}
            droneMuted={settings.droneMuted}
            onDroneVolumeChange={(droneVolume) =>
              setSettings((prev) => ({ ...prev, droneVolume, droneMuted: false }))
            }
            onDroneMuteToggle={() =>
              setSettings((prev) => ({ ...prev, droneMuted: !prev.droneMuted }))
            }
          />
        )}

        {settings.activeTab === 'metronome' && (
          <TabMetronome
            running={metronomeRunning}
            onToggle={handleMetronomeToggle}
            bpm={settings.bpm}
            onBpmChange={(bpm) => setSettings((prev) => ({ ...prev, bpm }))}
            beatsPerMeasure={settings.beatsPerMeasure}
            onBeatsChange={(beatsPerMeasure) =>
              setSettings((prev) => ({ ...prev, beatsPerMeasure }))
            }
            accentFirstBeat={settings.accentFirstBeat}
            onAccentChange={(accentFirstBeat) =>
              setSettings((prev) => ({ ...prev, accentFirstBeat }))
            }
            volume={settings.metronomeVolume}
            muted={settings.metronomeMuted}
            onVolumeChange={(metronomeVolume) =>
              setSettings((prev) => ({ ...prev, metronomeVolume, metronomeMuted: false }))
            }
            onMuteToggle={() =>
              setSettings((prev) => ({ ...prev, metronomeMuted: !prev.metronomeMuted }))
            }
          />
        )}

        {settings.activeTab === 'settings' && (
          <TabSettings
            theme={settings.theme}
            onThemeChange={(theme) => setSettings((prev) => ({ ...prev, theme }))}
            mode={settings.mode}
            onModeChange={(mode) => setSettings((prev) => ({ ...prev, mode }))}
            tongyinBase={settings.tongyinBase}
            onTongyinBaseChange={(tongyinBase) => setSettings((prev) => ({ ...prev, tongyinBase }))}
            scoreKey={settings.scoreKey}
            onScoreKeyChange={handleScoreKeyChange}
            instrumentKey={settings.instrumentKey}
            onInstrumentKeyChange={(instrumentKey) =>
              setSettings((prev) => ({ ...prev, instrumentKey }))
            }
            musicKey={settings.musicKey}
            onMusicKeyChange={handleMusicKeyChange}
            semitones={settings.semitones}
            onSemitonesChange={(semitones) => setSettings((prev) => ({ ...prev, semitones }))}
            speed={settings.speed}
            duration={duration}
            abA={settings.abA}
            abB={effectiveAbB}
            hasTrack={waveform !== null && duration > 0}
            onExportAudio={handleExportAudio}
            cachedFileName={fileName}
            audioHistory={audioHistory}
            onClearCachedAudio={handleClearCachedAudio}
            onResetAllSettings={handleResetAllSettings}
          />
        )}
      </main>

      {/* Bottom 3-Tab Navigation Bar */}
      <nav
        className="shrink-0 border-t safe-bottom z-20"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border-subtle)',
        }}
        aria-label="主導覽列"
      >
        <div className="max-w-2xl mx-auto w-full grid grid-cols-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = settings.activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSettings((prev) => ({ ...prev, activeTab: item.id }))}
                className="relative py-2 flex flex-col items-center justify-center gap-0.5 transition-colors"
                style={{
                  color: active ? 'var(--accent)' : 'var(--text-muted)',
                }}
                aria-current={active ? 'page' : undefined}
              >
                {active && (
                  <span
                    className="absolute top-0 left-1/4 right-1/4 h-[2.5px] rounded-b-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.badge && (
                    <span
                      className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </div>
                <span className="text-[11px] font-bold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default App;
