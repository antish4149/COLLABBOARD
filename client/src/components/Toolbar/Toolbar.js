import React from 'react';
import styles from './Toolbar.module.css';

const COLORS = [
  '#1a1a2e', '#ffffff', '#7c5cfc', '#fc5c7d',
  '#5cf8d3', '#f8c55c', '#4db8ff', '#ff7043',
  '#66bb6a', '#ab47bc'
];

const BRUSH_SIZES = [
  { size: 2, label: 'XS' },
  { size: 5, label: 'S' },
  { size: 10, label: 'M' },
  { size: 18, label: 'L' },
  { size: 28, label: 'XL' },
];

export default function Toolbar({ tool, setTool, color, setColor, brushSize, setBrushSize, onUndo, onRedo, onClear, canUndo, canRedo }) {
  return (
    <div className={styles.toolbar}>
      {/* Draw tools */}
      <ToolBtn label="Pencil" shortcut="P" active={tool === 'pencil'} onClick={() => setTool('pencil')}>✏️</ToolBtn>
      <ToolBtn label="Eraser" shortcut="E" active={tool === 'eraser'} onClick={() => setTool('eraser')}>🧹</ToolBtn>

      <Divider />

      {/* Colors */}
      <div className={styles.section}>
        {COLORS.map(c => (
          <button
            key={c}
            className={`${styles.colorDot} ${color === c ? styles.activeColor : ''}`}
            style={{ background: c, border: c === '#ffffff' ? '1px solid var(--border)' : 'none' }}
            onClick={() => { setColor(c); setTool('pencil'); }}
            title={c}
          />
        ))}
        <input
          type="color"
          className={styles.colorPicker}
          value={color}
          onChange={e => { setColor(e.target.value); setTool('pencil'); }}
          title="Custom color"
        />
      </div>

      <Divider />

      {/* Brush sizes */}
      <div className={styles.section}>
        {BRUSH_SIZES.map(({ size, label }) => (
          <button
            key={size}
            className={`${styles.brushBtn} ${brushSize === size ? styles.activeBrush : ''}`}
            onClick={() => setBrushSize(size)}
            title={`Brush size ${size}px`}
          >
            <span className={styles.brushDot} style={{ width: Math.min(size, 20), height: Math.min(size, 20), background: color }} />
          </button>
        ))}
      </div>

      <Divider />

      {/* History */}
      <ToolBtn label="Undo" shortcut="Ctrl+Z" onClick={onUndo} disabled={!canUndo}>↩️</ToolBtn>
      <ToolBtn label="Redo" shortcut="Ctrl+Y" onClick={onRedo} disabled={!canRedo}>↪️</ToolBtn>

      <Divider />

      {/* Clear */}
      <ToolBtn label="Clear Board" onClick={onClear} danger>🗑️</ToolBtn>
    </div>
  );
}

function ToolBtn({ children, label, shortcut, active, onClick, disabled, danger }) {
  return (
    <button
      className={`${styles.toolBtn} ${active ? styles.active : ''} ${danger ? styles.danger : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
    >
      {children}
      <span className={styles.tooltip}>{label}{shortcut && <em> {shortcut}</em>}</span>
    </button>
  );
}

function Divider() {
  return <div className={styles.divider} />;
}