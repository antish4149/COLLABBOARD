import { useRef, useState, useCallback, useEffect } from 'react';

const MAX_HISTORY = 30;

export const useCanvas = () => {
  const canvasRef = useRef(null);
  const [tool, setTool] = useState('pencil');
  const [color, setColor] = useState('#1a1a2e');
  const [brushSize, setBrushSize] = useState(5);
  const [isDrawing, setIsDrawing] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const lastPos = useRef({ x: 0, y: 0 });
  const ctxRef = useRef(null);

  const getCtx = useCallback(() => {
    if (!ctxRef.current && canvasRef.current) {
      ctxRef.current = canvasRef.current.getContext('2d');
    }
    return ctxRef.current;
  }, []);

  const saveSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvas.toDataURL('image/png');
  }, []);

  const pushHistory = useCallback(() => {
    const snap = saveSnapshot();
    if (!snap) return;
    setHistory(prev => {
      const trimmed = prev.slice(0, historyIndex + 1);
      const newHistory = [...trimmed, snap].slice(-MAX_HISTORY);
      return newHistory;
    });
    setHistoryIndex(prev => Math.min(prev + 1, MAX_HISTORY - 1));
  }, [historyIndex, saveSnapshot]);

  const restoreSnapshot = useCallback((dataUrl) => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = dataUrl;
  }, [getCtx]);

  const undo = useCallback(() => {
    if (historyIndex <= 0) return false;
    const newIndex = historyIndex - 1;
    restoreSnapshot(history[newIndex]);
    setHistoryIndex(newIndex);
    return saveSnapshot();
  }, [history, historyIndex, restoreSnapshot, saveSnapshot]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return false;
    const newIndex = historyIndex + 1;
    restoreSnapshot(history[newIndex]);
    setHistoryIndex(newIndex);
    return saveSnapshot();
  }, [history, historyIndex, restoreSnapshot, saveSnapshot]);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    pushHistory();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, [getCtx, pushHistory]);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if (e.touches) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const startDraw = useCallback((e) => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    e.preventDefault();
    pushHistory();
    setIsDrawing(true);
    const pos = getPos(e, canvas);
    lastPos.current = pos;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  }, [getCtx, pushHistory]);

  const draw = useCallback((e, onDrawData) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    e.preventDefault();
    const pos = getPos(e, canvas);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = brushSize * 4;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize;
    }

    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();

    // Emit draw data for socket broadcast
    if (onDrawData) {
      onDrawData({
        tool,
        color,
        brushSize,
        fromX: lastPos.current.x,
        fromY: lastPos.current.y,
        toX: pos.x,
        toY: pos.y,
        canvasWidth: canvas.width,
        canvasHeight: canvas.height
      });
    }

    lastPos.current = pos;
  }, [isDrawing, tool, color, brushSize, getCtx]);

  const stopDraw = useCallback(() => {
    const ctx = getCtx();
    if (ctx) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
    }
    setIsDrawing(false);
  }, [getCtx]);

  // Draw a remote stroke received via socket
  const drawRemote = useCallback((data) => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;

    const scaleX = canvas.width / (data.canvasWidth || canvas.width);
    const scaleY = canvas.height / (data.canvasHeight || canvas.height);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (data.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = data.brushSize * 4;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = data.color;
      ctx.lineWidth = data.brushSize;
    }

    ctx.beginPath();
    ctx.moveTo(data.fromX * scaleX, data.fromY * scaleY);
    ctx.lineTo(data.toX * scaleX, data.toY * scaleY);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }, [getCtx]);

  const loadImage = useCallback((dataUrl) => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    const img = new Image();
    img.onload = () => {
      const maxW = canvas.width * 0.6;
      const maxH = canvas.height * 0.6;
      let w = img.width, h = img.height;
      if (w > maxW) { h = h * maxW / w; w = maxW; }
      if (h > maxH) { w = w * maxH / h; h = maxH; }
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    };
    img.src = dataUrl;
  }, [getCtx]);

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctxRef.current = ctx;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Initial history entry
    setHistory([canvas.toDataURL()]);
    setHistoryIndex(0);
  }, []);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snapshot = canvas.toDataURL();
    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth;
    canvas.height = parent.clientHeight;
    const ctx = getCtx();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (snapshot) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = snapshot;
    }
  }, [getCtx]);

  return {
    canvasRef,
    tool, setTool,
    color, setColor,
    brushSize, setBrushSize,
    isDrawing,
    startDraw, draw, stopDraw,
    drawRemote,
    undo, redo,
    clearCanvas,
    restoreSnapshot,
    loadImage,
    saveSnapshot,
    initCanvas,
    resizeCanvas,
    canUndo: historyIndex > 0,
    canRedo: historyIndex < history.length - 1
  };
};