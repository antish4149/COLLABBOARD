import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useCanvas } from '../hooks/useCanvas';
import { connectSocket, disconnectSocket } from '../utils/socket';
import API from '../utils/api';
import Toolbar from '../components/Toolbar/Toolbar';
import ChatPanel from '../components/Chat/ChatPanel';
import UsersPanel from '../components/Chat/UsersPanel';
import FilesPanel from '../components/Chat/FilesPanel';
import styles from './Whiteboard.module.css';

export default function Whiteboard() {
  const { roomId } = useParams();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const socketRef = useRef(null);

  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [activePanel, setActivePanel] = useState('chat');
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenStream, setScreenStream] = useState(null);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [isHost, setIsHost] = useState(false);

  const canvas = useCanvas();
  const {
    canvasRef,
    restoreSnapshot,
    drawRemote,
    loadImage,
    initCanvas,
    resizeCanvas
  } = canvas;

  // ── Init room ────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      try {
        const res = await API.get(`/rooms/${roomId}`);
        setIsHost(res.data.hostId === user?.id);
        setMessages(res.data.messages || []);

        // Restore canvas from DB snapshot
        if (res.data.canvasSnapshot) {
          restoreSnapshot(res.data.canvasSnapshot);
        }
      } catch (err) {
        toast.error(err.response?.data?.message || 'Room not found');
        navigate('/dashboard');
        return;
      }
    };
    init();
  }, [roomId, navigate, restoreSnapshot, user?.id]);

  // ── Canvas init & resize ─────────────────────────────────────
  useEffect(() => {
    initCanvas();
    const handleResize = () => resizeCanvas();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [initCanvas, resizeCanvas]);

  // ── Socket connection ─────────────────────────────────────────
  useEffect(() => {
    const socket = connectSocket();
    socketRef.current = socket;

    socket.emit('join-room', {
      roomId
    });

    // Receive canvas restore from server
    socket.on('canvas-restore', ({ canvasSnapshot }) => {
      if (canvasSnapshot) restoreSnapshot(canvasSnapshot);
    });

    // Receive remote drawings
    socket.on('draw', (drawData) => {
      drawRemote(drawData);
    });

    // History sync (undo/redo from others)
    socket.on('history-change', ({ canvasSnapshot }) => {
      if (canvasSnapshot) restoreSnapshot(canvasSnapshot);
    });

    // Clear board from others
    socket.on('clear-board', () => {
      const c = canvasRef.current;
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
      }
      toast.info('Canvas was cleared');
    });

    // Users list updates
    socket.on('users-update', (list) => setUsers(list));

    // User joined/left
    socket.on('user-joined', ({ message }) => toast.info(message));
    socket.on('user-left', ({ message }) => toast.info(message));

    // Chat messages
    socket.on('chat-message', (msg) => {
      setMessages(prev => [...prev, msg]);
    });

    // File share
    socket.on('file-share', (fileData) => {
      if (fileData.type?.startsWith('image/')) {
        loadImage(fileData.dataUrl);
        toast.info(`${fileData.uploaderName} shared an image`);
      }
    });

    // Canvas saved
    socket.on('canvas-saved', ({ message }) => toast.success(message));

    return () => {
      socket.off('canvas-restore');
      socket.off('draw');
      socket.off('history-change');
      socket.off('clear-board');
      socket.off('users-update');
      socket.off('user-joined');
      socket.off('user-left');
      socket.off('chat-message');
      socket.off('file-share');
      socket.off('canvas-saved');
    };
  }, [roomId, user, restoreSnapshot, drawRemote, canvasRef, loadImage]);

  // ── Draw handler (emit to socket) ───────────────────────────
  const handleDraw = useCallback((e) => {
    canvas.draw(e, (drawData) => {
      socketRef.current?.emit('draw', { roomId, drawData });
    });

    // Emit cursor position
    const c = canvas.canvasRef.current;
    if (c) {
      const rect = c.getBoundingClientRect();
      const x = ((e.clientX || e.touches?.[0]?.clientX) - rect.left) / rect.width;
      const y = ((e.clientY || e.touches?.[0]?.clientY) - rect.top) / rect.height;
      socketRef.current?.emit('cursor-move', { roomId, x, y });
    }
  }, [roomId, canvas]);

  // ── Undo/Redo ────────────────────────────────────────────────
  const handleUndo = useCallback(() => {
    const snap = canvas.undo();
    if (snap) socketRef.current?.emit('history-change', { roomId, canvasSnapshot: snap });
    else toast.error('Nothing to undo');
  }, [canvas, roomId]);

  const handleRedo = useCallback(() => {
    const snap = canvas.redo();
    if (snap) socketRef.current?.emit('history-change', { roomId, canvasSnapshot: snap });
    else toast.error('Nothing to redo');
  }, [canvas, roomId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.ctrlKey && e.key === 'z') { e.preventDefault(); handleUndo(); }
      if (e.ctrlKey && e.key === 'y') { e.preventDefault(); handleRedo(); }
      if (e.key === 'p') canvas.setTool('pencil');
      if (e.key === 'e') canvas.setTool('eraser');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, canvas]);

  // ── Clear board ──────────────────────────────────────────────
  const clearBoard = () => {
    canvas.clearCanvas();
    socketRef.current?.emit('clear-board', { roomId });
    setShowClearConfirm(false);
    toast.success('Board cleared');
  };

  // ── Save to cloud ────────────────────────────────────────────
  const saveToCloud = async () => {
    const snap = canvas.saveSnapshot();
    socketRef.current?.emit('save-canvas', { roomId, canvasSnapshot: snap });
    setShowSaveModal(false);
  };

  // ── Export PNG ───────────────────────────────────────────────
  const exportPNG = () => {
    const snap = canvas.saveSnapshot();
    const link = document.createElement('a');
    link.download = `whiteboard-${roomId}.png`;
    link.href = snap;
    link.click();
    toast.success('Exported as PNG!');
    setShowSaveModal(false);
  };

  // ── Screen share ─────────────────────────────────────────────
  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStream?.getTracks().forEach(t => t.stop());
      setScreenStream(null);
      setScreenSharing(false);
      socketRef.current?.emit('screen-share-stop', { roomId });
      toast.info('Screen sharing stopped');
    } else {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        setScreenStream(stream);
        setScreenSharing(true);
        socketRef.current?.emit('screen-share-start', { roomId });
        toast.success('Screen sharing started!');
        stream.getVideoTracks()[0].onended = () => {
          setScreenSharing(false);
          setScreenStream(null);
        };
      } catch {
        toast.error('Screen share cancelled');
      }
    }
  };

  // ── Chat ─────────────────────────────────────────────────────
  const sendMessage = (text) => {
    if (!text?.trim()) return;
    socketRef.current?.emit('chat-message', { roomId, text });
  };

  // ── File upload ──────────────────────────────────────────────
  const handleFileUpload = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const fileData = {
        name: file.name,
        type: file.type,
        dataUrl: e.target.result,
        uploaderName: user?.name
      };
      if (file.type.startsWith('image/')) {
        canvas.loadImage(e.target.result);
        socketRef.current?.emit('file-share', { roomId, fileData });
        toast.success('Image added to canvas!');
      }
    };
    reader.readAsDataURL(file);
  };

  // ── Leave ────────────────────────────────────────────────────
  const handleLeave = async (save = false) => {
    if (save) await saveToCloud();
    disconnectSocket();
    navigate('/dashboard');
  };

  const copyRoomLink = () => {
    navigator.clipboard.writeText(window.location.href);
    toast.success('Link copied to clipboard!');
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.logoMark} onClick={() => setShowLeaveConfirm(true)} title="Back to dashboard">✏️</div>
          <div className={styles.roomBadge}>
            <span className={styles.dot} />
            Room: <strong>{roomId}</strong>
          </div>
          <span className={styles.userCount}>👥 {users.length}</span>
          {isHost && <span className={styles.hostBadge}>HOST</span>}
        </div>
        <div className={styles.headerRight}>
          <button className={styles.iconBtn} onClick={toggleTheme} title="Toggle theme">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          <button className={styles.btnOutline} onClick={() => setShowShareModal(true)}>🔗 Share</button>
          <button className={`${styles.btnOutline} ${styles.danger}`} onClick={() => setShowLeaveConfirm(true)}>Leave</button>
        </div>
      </header>

      {/* Body */}
      <div className={styles.body}>
        {/* Toolbar */}
        <Toolbar
          tool={canvas.tool}
          setTool={canvas.setTool}
          color={canvas.color}
          setColor={canvas.setColor}
          brushSize={canvas.brushSize}
          setBrushSize={canvas.setBrushSize}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onClear={() => setShowClearConfirm(true)}
          canUndo={canvas.canUndo}
          canRedo={canvas.canRedo}
        />

        {/* Canvas */}
        <div className={styles.canvasWrap} id="canvasArea">
          <canvas
            ref={canvas.canvasRef}
            id="mainCanvas"
            style={{ cursor: canvas.tool === 'eraser' ? 'cell' : 'crosshair', display: 'block', width: '100%', height: '100%' }}
            onMouseDown={canvas.startDraw}
            onMouseMove={handleDraw}
            onMouseUp={canvas.stopDraw}
            onMouseLeave={canvas.stopDraw}
            onTouchStart={canvas.startDraw}
            onTouchMove={handleDraw}
            onTouchEnd={canvas.stopDraw}
          />
        </div>

        {/* Right Panel */}
        <aside className={styles.rightPanel}>
          <div className={styles.panelTabs}>
            {['chat', 'users', 'files'].map(tab => (
              <button
                key={tab}
                className={`${styles.panelTab} ${activePanel === tab ? styles.active : ''}`}
                onClick={() => setActivePanel(tab)}
              >
                {tab === 'chat' ? '💬' : tab === 'users' ? '👥' : '📁'} {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
          {activePanel === 'chat' && <ChatPanel messages={messages} onSend={sendMessage} currentUser={user} />}
          {activePanel === 'users' && <UsersPanel users={users} currentUserId={user?.id} />}
          {activePanel === 'files' && <FilesPanel onUpload={handleFileUpload} />}
        </aside>
      </div>

      {/* Bottom Bar */}
      <div className={styles.bottomBar}>
        <button className={`${styles.bottomBtn} ${screenSharing ? styles.active : ''}`} onClick={toggleScreenShare}>
          📺 {screenSharing ? 'Stop Sharing' : 'Screen Share'}
        </button>
        <button className={styles.bottomBtn} onClick={() => setShowSaveModal(true)}>💾 Save</button>
        <button className={styles.bottomBtn} onClick={exportPNG}>⬇️ Export PNG</button>
        <button className={styles.bottomBtn} onClick={() => setShowShareModal(true)}>🔗 Share Room</button>
        {screenSharing && <span className={styles.shareIndicator}><span className={styles.dot} /> Screen sharing active</span>}
      </div>

      {/* ── MODALS ── */}

      {/* Clear Confirm */}
      {showClearConfirm && (
        <Modal onClose={() => setShowClearConfirm(false)}>
          <h3>Clear the board?</h3>
          <p>This will remove all drawings for everyone in this room.</p>
          <div className={styles.modalActions}>
            <button className={styles.btnOutline} onClick={() => setShowClearConfirm(false)}>Cancel</button>
            <button className={`${styles.btnAccent} ${styles.danger}`} onClick={clearBoard}>Clear Board</button>
          </div>
        </Modal>
      )}

      {/* Save Modal */}
      {showSaveModal && (
        <Modal onClose={() => setShowSaveModal(false)}>
          <h3>Save Whiteboard</h3>
          <p>Choose how to save your work</p>
          <div className={styles.saveOptions}>
            <div className={styles.saveOpt} onClick={exportPNG}>
              <div className={styles.saveOptIcon}>🖼️</div>
              <div>Export as PNG</div>
            </div>
            <div className={styles.saveOpt} onClick={saveToCloud}>
              <div className={styles.saveOptIcon}>☁️</div>
              <div>Save to Cloud</div>
            </div>
          </div>
        </Modal>
      )}

      {/* Share Modal */}
      {showShareModal && (
        <Modal onClose={() => setShowShareModal(false)}>
          <h3>Share Room</h3>
          <p>Invite others to collaborate in real-time</p>
          <div className={styles.roomIdDisplay}>{roomId}</div>
          <div className={styles.shareLinkRow}>
            <input className={styles.shareInput} readOnly value={window.location.href} />
            <button className={styles.copyBtn} onClick={copyRoomLink}>Copy</button>
          </div>
          <div className={styles.modalActions}>
            <button className={styles.btnAccent} onClick={() => setShowShareModal(false)}>Done</button>
          </div>
        </Modal>
      )}

      {/* Leave Confirm */}
      {showLeaveConfirm && (
        <Modal onClose={() => setShowLeaveConfirm(false)}>
          <h3>Leave whiteboard?</h3>
          <p>Would you like to save your work before leaving?</p>
          <div className={styles.modalActions}>
            <button className={styles.btnOutline} onClick={() => handleLeave(false)}>Leave without saving</button>
            <button className={styles.btnAccent} onClick={() => handleLeave(true)}>Save & Leave</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── Reusable Modal wrapper ─────────────────────────────────────
function Modal({ children, onClose }) {
  return (
    <div className={styles.overlay} onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={styles.modal}>
        {children}
      </div>
    </div>
  );
}