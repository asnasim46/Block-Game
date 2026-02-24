/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, Pause, ChevronLeft, ChevronRight, ChevronDown, ArrowUp, Zap, Settings, Volume2, VolumeX, Eye, EyeOff, Trophy } from 'lucide-react';

// --- Constants & Types ---

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;

type PieceType = 'I' | 'J' | 'L' | 'O' | 'S' | 'T' | 'Z';

interface Tetromino {
  shape: number[][];
  color: string;
  type: PieceType;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const TETROMINOES: Record<PieceType, Tetromino> = {
  'I': {
    shape: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    color: '#00f2ff',
    type: 'I'
  },
  'J': {
    shape: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    color: '#3d5afe',
    type: 'J'
  },
  'L': {
    shape: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    color: '#ff9100',
    type: 'L'
  },
  'O': {
    shape: [[1, 1], [1, 1]],
    color: '#ffea00',
    type: 'O'
  },
  'S': {
    shape: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    color: '#00e676',
    type: 'S'
  },
  'T': {
    shape: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    color: '#d500f9',
    type: 'T'
  },
  'Z': {
    shape: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    color: '#ff1744',
    type: 'Z'
  }
};

// SRS Wall Kick Data (Standard)
const WALL_KICKS: Record<string, number[][]> = {
  '0-1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1-0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1-2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2-1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2-3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3-2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3-0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0-3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const WALL_KICKS_I: Record<string, number[][]> = {
  '0-1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1-0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1-2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2-1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2-3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3-2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3-0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0-3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

// --- Audio Manager ---

class AudioManager {
  ctx: AudioContext | null = null;
  masterGain: GainNode | null = null;
  bgmInterval: any = null;
  enabled = true;
  bgmEnabled = true;
  currentLevel = 1;
  step = 0;

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);
    this.masterGain.gain.value = 0.3;
  }

  playSFX(freq: number, type: OscillatorType = 'sine', duration = 0.1, volume = 0.5) {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq / 2, this.ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  playNote(freq: number, duration: number, volume: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  startBGM(level: number) {
    this.currentLevel = level;
    if (!this.bgmEnabled || !this.ctx || !this.masterGain) return;
    if (this.bgmInterval) this.stopBGM();
    
    const playStep = () => {
      const tempo = Math.max(150, 400 - (this.currentLevel - 1) * 30);
      const notes = [110, 130, 146, 164]; // A2, C3, D3, E3
      const note = notes[this.step % notes.length];
      
      // Bass line
      this.playNote(note, tempo / 1000, 0.05);
      
      // Snare-like noise on every 4th step
      if (this.step % 4 === 2) {
        this.playSFX(200, 'square', 0.05, 0.02);
      }

      this.step++;
      this.bgmInterval = setTimeout(playStep, tempo);
    };

    playStep();
  }

  stopBGM() {
    if (this.bgmInterval) {
      clearTimeout(this.bgmInterval);
      this.bgmInterval = null;
    }
    this.step = 0;
  }
}

const audio = new AudioManager();

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nextCanvasRef = useRef<HTMLCanvasElement>(null);
  const holdCanvasRef = useRef<HTMLCanvasElement>(null);
  
  const [gameState, setGameState] = useState<'START' | 'PLAYING' | 'PAUSED' | 'GAMEOVER'>('START');
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [lines, setLines] = useState(0);
  const [highScore, setHighScore] = useState(() => Number(localStorage.getItem('neon-blocks-highscore')) || 0);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState({
    sfx: true,
    bgm: true,
    ghost: true
  });
  const [isShaking, setIsShaking] = useState(false);
  
  const gameRef = useRef({
    grid: Array.from({ length: ROWS }, () => Array(COLS).fill(0)),
    currentPiece: null as any,
    nextQueue: [] as PieceType[],
    holdPiece: null as PieceType | null,
    canHold: true,
    lastTime: 0,
    dropCounter: 0,
    dropInterval: 1000,
    lockDelayCounter: 0,
    lockDelayLimit: 500,
    particles: [] as Particle[],
    combo: 0,
    lastWasTSpin: false,
  });

  // --- Game Logic Functions ---

  const createPiece = useCallback((type: PieceType) => {
    return {
      ...TETROMINOES[type],
      pos: { x: Math.floor(COLS / 2) - 2, y: 0 },
      rotation: 0
    };
  }, []);

  const resetGame = useCallback(() => {
    audio.init();
    gameRef.current.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    gameRef.current.nextQueue = Array.from({ length: 3 }, () => {
      const types: PieceType[] = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
      return types[Math.floor(Math.random() * types.length)];
    });
    gameRef.current.holdPiece = null;
    gameRef.current.canHold = true;
    gameRef.current.currentPiece = createPiece(gameRef.current.nextQueue.shift()!);
    gameRef.current.nextQueue.push(['I', 'J', 'L', 'O', 'S', 'T', 'Z'][Math.floor(Math.random() * 7)] as PieceType);
    gameRef.current.combo = 0;
    gameRef.current.particles = [];
    
    setScore(0);
    setLevel(1);
    setLines(0);
    gameRef.current.dropInterval = 1000;
    setGameState('PLAYING');
    if (settings.bgm) audio.startBGM(1);
  }, [createPiece, settings.bgm]);

  const collide = (grid: number[][], piece: any) => {
    const { shape, pos } = piece;
    for (let y = 0; y < shape.length; ++y) {
      for (let x = 0; x < shape[y].length; ++x) {
        if (shape[y][x] !== 0 &&
           (grid[y + pos.y] === undefined || grid[y + pos.y][x + pos.x] === undefined ||
            grid[y + pos.y][x + pos.x] !== 0)) {
          return true;
        }
      }
    }
    return false;
  };

  const merge = (grid: number[][], piece: any) => {
    piece.shape.forEach((row: number[], y: number) => {
      row.forEach((value: number, x: number) => {
        if (value !== 0) {
          grid[y + piece.pos.y][x + piece.pos.x] = piece.color as any;
        }
      });
    });
  };

  const rotate = (matrix: number[][], dir: number) => {
    const rotated = matrix.map((_, index) => matrix.map(col => col[index]));
    if (dir > 0) return rotated.map(row => row.reverse());
    return rotated.reverse();
  };

  const checkTSpin = (piece: any, grid: number[][]) => {
    if (piece.type !== 'T') return false;
    // T-Spin 3-corner rule
    const corners = [
      { x: 0, y: 0 }, { x: 2, y: 0 },
      { x: 0, y: 2 }, { x: 2, y: 2 }
    ];
    let occupied = 0;
    corners.forEach(c => {
      const gx = piece.pos.x + c.x;
      const gy = piece.pos.y + c.y;
      if (gy < 0 || gy >= ROWS || gx < 0 || gx >= COLS || grid[gy][gx] !== 0) {
        occupied++;
      }
    });
    return occupied >= 3;
  };

  const playerRotate = (dir: number) => {
    const piece = gameRef.current.currentPiece;
    const oldRotation = piece.rotation;
    const newRotation = (oldRotation + dir + 4) % 4;
    const newShape = rotate(piece.shape, dir);
    
    const kickKey = `${oldRotation}-${newRotation}`;
    const kicks = piece.type === 'I' ? WALL_KICKS_I[kickKey] : WALL_KICKS[kickKey];
    
    for (const [kx, ky] of kicks || [[0, 0]]) {
      const testPiece = { ...piece, shape: newShape, pos: { x: piece.pos.x + kx, y: piece.pos.y - ky } };
      if (!collide(gameRef.current.grid, testPiece)) {
        piece.shape = newShape;
        piece.pos = testPiece.pos;
        piece.rotation = newRotation;
        gameRef.current.lastWasTSpin = checkTSpin(piece, gameRef.current.grid);
        if (settings.sfx) audio.playSFX(440, 'sine', 0.05);
        // Reset lock delay on successful move/rotate
        gameRef.current.lockDelayCounter = 0;
        return;
      }
    }
  };

  const playerDrop = () => {
    const piece = gameRef.current.currentPiece;
    piece.pos.y++;
    if (collide(gameRef.current.grid, piece)) {
      piece.pos.y--;
      // Lock delay check
      if (gameRef.current.lockDelayCounter < gameRef.current.lockDelayLimit) {
        return;
      }
      lockPiece();
    } else {
      gameRef.current.dropCounter = 0;
      gameRef.current.lockDelayCounter = 0;
    }
  };

  const lockPiece = () => {
    const piece = gameRef.current.currentPiece;
    merge(gameRef.current.grid, piece);
    if (settings.sfx) audio.playSFX(220, 'square', 0.1);
    playerReset();
    arenaSweep();
  };

  const hardDrop = () => {
    const piece = gameRef.current.currentPiece;
    while (!collide(gameRef.current.grid, piece)) {
      piece.pos.y++;
    }
    piece.pos.y--;
    lockPiece();
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 200);
  };

  const playerMove = (dir: number) => {
    const piece = gameRef.current.currentPiece;
    piece.pos.x += dir;
    if (collide(gameRef.current.grid, piece)) {
      piece.pos.x -= dir;
    } else {
      if (settings.sfx) audio.playSFX(330, 'sine', 0.05);
      gameRef.current.lockDelayCounter = 0;
    }
  };

  const playerHold = () => {
    if (!gameRef.current.canHold) return;
    if (settings.sfx) audio.playSFX(660, 'sine', 0.1);
    
    const currentType = gameRef.current.currentPiece.type;
    if (gameRef.current.holdPiece === null) {
      gameRef.current.holdPiece = currentType;
      gameRef.current.currentPiece = createPiece(gameRef.current.nextQueue.shift()!);
      gameRef.current.nextQueue.push(['I', 'J', 'L', 'O', 'S', 'T', 'Z'][Math.floor(Math.random() * 7)] as PieceType);
    } else {
      const nextType = gameRef.current.holdPiece;
      gameRef.current.holdPiece = currentType;
      gameRef.current.currentPiece = createPiece(nextType);
    }
    
    gameRef.current.canHold = false;
  };

  const playerReset = () => {
    const nextType = gameRef.current.nextQueue.shift()!;
    gameRef.current.nextQueue.push(['I', 'J', 'L', 'O', 'S', 'T', 'Z'][Math.floor(Math.random() * 7)] as PieceType);
    gameRef.current.currentPiece = createPiece(nextType);
    gameRef.current.canHold = true;
    gameRef.current.lockDelayCounter = 0;
    
    if (collide(gameRef.current.grid, gameRef.current.currentPiece)) {
      setGameState('GAMEOVER');
      audio.stopBGM();
      if (settings.sfx) audio.playSFX(110, 'sawtooth', 0.5);
    }
  };

  const spawnParticles = (y: number, color: string) => {
    for (let x = 0; x < COLS; x++) {
      for (let i = 0; i < 5; i++) {
        gameRef.current.particles.push({
          x: x * BLOCK_SIZE + Math.random() * BLOCK_SIZE,
          y: y * BLOCK_SIZE + Math.random() * BLOCK_SIZE,
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10,
          life: 1.0,
          color
        });
      }
    }
  };

  const arenaSweep = () => {
    let rowCount = 0;
    outer: for (let y = ROWS - 1; y > 0; --y) {
      for (let x = 0; x < COLS; ++x) {
        if (gameRef.current.grid[y][x] === 0) {
          continue outer;
        }
      }
      // Line clear!
      const color = gameRef.current.grid[y].find(c => c !== 0) || '#fff';
      spawnParticles(y, color as string);
      
      const row = gameRef.current.grid.splice(y, 1)[0].fill(0);
      gameRef.current.grid.unshift(row);
      ++y;
      rowCount++;
    }
    
    if (rowCount > 0) {
      const isTSpin = gameRef.current.lastWasTSpin;
      const combo = gameRef.current.combo;
      let basePoints = [0, 100, 300, 500, 800][rowCount];
      
      if (isTSpin) {
        basePoints *= 2;
        if (settings.sfx) audio.playSFX(880, 'sawtooth', 0.2);
      } else {
        if (settings.sfx) {
          const freqs = [0, 440, 554, 659, 880];
          audio.playSFX(freqs[rowCount], 'sine', 0.15);
        }
      }

      const comboBonus = combo * 50;
      setScore(prev => {
        const newScore = prev + (basePoints + comboBonus) * level;
        if (newScore > highScore) {
          setHighScore(newScore);
          localStorage.setItem('neon-blocks-highscore', newScore.toString());
        }
        return newScore;
      });

      setLines(prev => {
        const newLines = prev + rowCount;
        const newLevel = Math.floor(newLines / 10) + 1;
        if (newLevel > level) {
          setLevel(newLevel);
          gameRef.current.dropInterval = Math.max(100, 1000 - (newLevel - 1) * 100);
          if (settings.bgm) audio.startBGM(newLevel);
        }
        return newLines;
      });
      gameRef.current.combo++;
    } else {
      gameRef.current.combo = 0;
    }
    gameRef.current.lastWasTSpin = false;
  };

  // --- Rendering Functions ---

  const drawBlock = (ctx: CanvasRenderingContext2D, x: number, y: number, color: string, isGhost = false) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = isGhost ? 0.2 : 1;
    ctx.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    
    if (!isGhost) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * BLOCK_SIZE + 2, y * BLOCK_SIZE + 2, BLOCK_SIZE - 4, BLOCK_SIZE - 4);
    }
    ctx.globalAlpha = 1;
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x * BLOCK_SIZE, 0); ctx.lineTo(x * BLOCK_SIZE, ROWS * BLOCK_SIZE); ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y * BLOCK_SIZE); ctx.lineTo(COLS * BLOCK_SIZE, y * BLOCK_SIZE); ctx.stroke();
    }

    // Arena
    gameRef.current.grid.forEach((row, y) => {
      row.forEach((value, x) => { if (value !== 0) drawBlock(ctx, x, y, value as any); });
    });

    // Current Piece
    if (gameRef.current.currentPiece) {
      const piece = gameRef.current.currentPiece;
      if (settings.ghost) {
        const ghost = { ...piece, pos: { ...piece.pos } };
        while (!collide(gameRef.current.grid, ghost)) ghost.pos.y++;
        ghost.pos.y--;
        ghost.shape.forEach((row: number[], y: number) => {
          row.forEach((value: number, x: number) => { if (value !== 0) drawBlock(ctx, x + ghost.pos.x, y + ghost.pos.y, ghost.color, true); });
        });
      }
      piece.shape.forEach((row: number[], y: number) => {
        row.forEach((value: number, x: number) => { if (value !== 0) drawBlock(ctx, x + piece.pos.x, y + piece.pos.y, piece.color); });
      });
    }

    // Particles
    gameRef.current.particles.forEach((p, i) => {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.life;
      ctx.fillRect(p.x, p.y, 4, 4);
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.02;
      if (p.life <= 0) gameRef.current.particles.splice(i, 1);
    });
    ctx.globalAlpha = 1;

    // Next Queue & Hold
    const drawSide = (canvas: HTMLCanvasElement | null, items: PieceType[] | PieceType | null) => {
      if (!canvas) return;
      const sCtx = canvas.getContext('2d');
      if (!sCtx) return;
      sCtx.fillStyle = '#141419';
      sCtx.fillRect(0, 0, canvas.width, canvas.height);
      const list = Array.isArray(items) ? items : [items].filter(Boolean) as PieceType[];
      list.forEach((type, i) => {
        const piece = TETROMINOES[type];
        piece.shape.forEach((row, y) => {
          row.forEach((value, x) => {
            if (value !== 0) {
              const size = 20;
              sCtx.fillStyle = (canvas === holdCanvasRef.current && !gameRef.current.canHold) ? '#555' : piece.color;
              sCtx.fillRect(x * size + 20, y * size + (i * 80) + 20, size - 2, size - 2);
            }
          });
        });
      });
    };
    drawSide(nextCanvasRef.current, gameRef.current.nextQueue);
    drawSide(holdCanvasRef.current, gameRef.current.holdPiece);
  }, [settings.ghost]);

  // --- Game Loop ---

  useEffect(() => {
    let animationId: number;
    const update = (time = 0) => {
      if (gameState === 'PLAYING') {
        const deltaTime = time - gameRef.current.lastTime;
        gameRef.current.lastTime = time;
        
        gameRef.current.dropCounter += deltaTime;
        
        // If at bottom, increment lock delay
        const piece = gameRef.current.currentPiece;
        if (piece) {
          const test = { ...piece, pos: { ...piece.pos, y: piece.pos.y + 1 } };
          if (collide(gameRef.current.grid, test)) {
            gameRef.current.lockDelayCounter += deltaTime;
          }
        }

        if (gameRef.current.dropCounter > gameRef.current.dropInterval) {
          playerDrop();
        }
        draw();
      }
      animationId = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(animationId);
  }, [gameState, draw]);

  // --- Input Handling ---

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (gameState !== 'PLAYING') return;
      switch (e.key) {
        case 'ArrowLeft': playerMove(-1); break;
        case 'ArrowRight': playerMove(1); break;
        case 'ArrowDown': playerDrop(); break;
        case 'ArrowUp': playerRotate(1); break;
        case 'q': case 'Q': playerRotate(-1); break;
        case ' ': hardDrop(); break;
        case 'Shift': playerHold(); break;
        case 'p': case 'P': case 'Escape': setGameState('PAUSED'); break;
      }
      draw();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gameState, draw]);

  const toggleSetting = (key: keyof typeof settings) => {
    setSettings(prev => {
      const next = { ...prev, [key]: !prev[key] };
      if (key === 'sfx') audio.enabled = next.sfx;
      if (key === 'bgm') {
        audio.bgmEnabled = next.bgm;
        if (next.bgm && gameState === 'PLAYING') audio.startBGM(level);
        else audio.stopBGM();
      }
      return next;
    });
  };

  useEffect(() => {
    // Initial sync
    audio.enabled = settings.sfx;
    audio.bgmEnabled = settings.bgm;
    return () => audio.stopBGM();
  }, []);

  return (
    <div className="game-container">
      {/* Settings Overlay */}
      <div className="settings-overlay">
        <button className="p-2 bg-white/5 rounded-full hover:bg-white/10" onClick={() => setShowSettings(!showSettings)}>
          <Settings className="w-6 h-6" />
        </button>
        <AnimatePresence>
          {showSettings && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="settings-panel mt-2">
              <div className="setting-row">
                <span className="text-sm">SFX</span>
                <div className={`toggle-btn ${settings.sfx ? 'active' : ''}`} onClick={() => toggleSetting('sfx')}>
                  <div className="toggle-knob" />
                </div>
              </div>
              <div className="setting-row">
                <span className="text-sm">BGM</span>
                <div className={`toggle-btn ${settings.bgm ? 'active' : ''}`} onClick={() => toggleSetting('bgm')}>
                  <div className="toggle-knob" />
                </div>
              </div>
              <div className="setting-row">
                <span className="text-sm">Ghost</span>
                <div className={`toggle-btn ${settings.ghost ? 'active' : ''}`} onClick={() => toggleSetting('ghost')}>
                  <div className="toggle-knob" />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Left Panel */}
      <div className="flex flex-col gap-4">
        <div className="panel w-32">
          <span className="stat-label">Hold</span>
          <div className="canvas-wrapper mt-2"><canvas ref={holdCanvasRef} width={100} height={100} /></div>
        </div>
        <div className="panel w-32">
          <span className="stat-label">Best</span>
          <div className="stat-value text-xl flex items-center gap-1"><Trophy className="w-4 h-4 text-yellow-500" /> {highScore.toLocaleString()}</div>
        </div>
      </div>

      {/* Center Board */}
      <div className={`canvas-wrapper ${isShaking ? 'shake' : ''}`}>
        <canvas ref={canvasRef} width={COLS * BLOCK_SIZE} height={ROWS * BLOCK_SIZE} />
        <AnimatePresence>
          {gameState === 'START' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="overlay">
              <Zap className="w-16 h-16 text-cyan-400 mb-4 animate-pulse" />
              <h1 className="text-4xl font-black mb-2 tracking-tighter italic">NEON BLOCKS</h1>
              <p className="text-sm text-gray-400 mb-6">A modern puzzle experience</p>
              <button className="btn" onClick={resetGame}><Play className="inline-block mr-2 w-4 h-4" /> Start Game</button>
            </motion.div>
          )}
          {gameState === 'PAUSED' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="overlay">
              <Pause className="w-16 h-16 text-yellow-400 mb-4" />
              <h2 className="text-3xl font-bold mb-6">PAUSED</h2>
              <button className="btn" onClick={() => setGameState('PLAYING')}><Play className="inline-block mr-2 w-4 h-4" /> Resume</button>
            </motion.div>
          )}
          {gameState === 'GAMEOVER' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="overlay">
              <h2 className="text-4xl font-black text-red-500 mb-2">GAME OVER</h2>
              <div className="mb-6"><p className="stat-label">Final Score</p><p className="text-3xl font-mono font-bold text-white">{score.toLocaleString()}</p></div>
              <button className="btn" onClick={resetGame}><RotateCcw className="inline-block mr-2 w-4 h-4" /> Try Again</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Right Panel */}
      <div className="flex flex-col gap-4">
        <div className="panel w-40">
          <div className="mb-6 w-full"><span className="stat-label">Score</span><div className="stat-value">{score.toLocaleString()}</div></div>
          <div className="mb-6 w-full"><span className="stat-label">Level</span><div className="stat-value">{level}</div></div>
          <div className="w-full"><span className="stat-label">Lines</span><div className="stat-value">{lines}</div></div>
        </div>
        <div className="panel w-40">
          <span className="stat-label">Next</span>
          <div className="canvas-wrapper mt-2"><canvas ref={nextCanvasRef} width={100} height={240} /></div>
        </div>
      </div>

      {/* Mobile Controls */}
      <div className="md:hidden fixed bottom-8 left-0 right-0 flex flex-col items-center px-4">
        <div className="touch-controls">
          <div className="touch-btn" onPointerDown={() => playerMove(-1)}><ChevronLeft /></div>
          <div className="touch-btn" onPointerDown={() => playerDrop()}><ChevronDown /></div>
          <div className="touch-btn" onPointerDown={() => playerMove(1)}><ChevronRight /></div>
          <div className="touch-btn" onPointerDown={() => playerRotate(-1)}><RotateCcw className="w-5 h-5" /></div>
          <div className="touch-btn" onPointerDown={() => playerRotate(1)}><ArrowUp /></div>
          <div className="touch-btn" onPointerDown={() => hardDrop()}><Zap className="w-5 h-5" /></div>
        </div>
      </div>
    </div>
  );
}
