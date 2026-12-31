import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { toast } from 'react-toastify';
import API from '../utils/api';
import styles from './Dashboard.module.css';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [joinId, setJoinId] = useState('');
  const [showJoin, setShowJoin] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchRooms();
  }, []);

  const fetchRooms = async () => {
    try {
      const res = await API.get('/rooms/my-rooms');
      setRooms(res.data);
    } catch {
      // silent fail
    }
  };

  const createRoom = async () => {
    setLoading(true);
    try {
      const res = await API.post('/rooms/create', { name: 'Untitled Board' });
      toast.success(`Room created: ${res.data.roomId}`);
      navigate(`/room/${res.data.roomId}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create room');
    } finally {
      setLoading(false);
    }
  };

  const joinRoom = () => {
    const id = joinId.trim().toUpperCase();
    if (!id) return toast.error('Enter a valid Room ID');
    navigate(`/room/${id}`);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
    toast.success('Signed out');
  };

  const initials = user?.name?.charAt(0)?.toUpperCase() || 'U';
  const timeOfDay = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.logo}>
          <div className={styles.logoMark}>✏️</div>
          <span className={styles.logoText}>Collab<span>Board</span></span>
        </div>
        <div className={styles.headerRight}>
          <button className={styles.themeBtn} onClick={toggleTheme} title="Toggle theme">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          <div className={styles.userPill}>
            <div className={styles.avatar}>{initials}</div>
            <span>{user?.name}</span>
          </div>
          <button className={styles.btnOutline} onClick={handleLogout}>Sign out</button>
        </div>
      </header>

      {/* Content */}
      <main className={styles.main}>
        <div className={styles.welcome}>
          <h2>{timeOfDay()}, {user?.name?.split(' ')[0]} 👋</h2>
          <p>Start a new whiteboard or join an existing session</p>
        </div>

        {/* Action Cards */}
        <div className={styles.cardGrid}>
          <div className={styles.card} onClick={createRoom} data-type="new">
            <div className={styles.cardIcon}>➕</div>
            <div className={styles.cardTitle}>New Whiteboard</div>
            <div className={styles.cardMeta}>Create a fresh canvas</div>
            {loading && <div className={styles.cardLoading} />}
          </div>

          <div className={styles.card} onClick={() => setShowJoin(true)} data-type="join">
            <div className={styles.cardIcon}>🔗</div>
            <div className={styles.cardTitle}>Join Session</div>
            <div className={styles.cardMeta}>Enter a Room ID to collaborate</div>
          </div>
        </div>

        {/* Join Room Inline */}
        {showJoin && (
          <div className={styles.joinBox}>
            <div className={styles.joinInner}>
              <input
                className={styles.joinInput}
                placeholder="Enter Room ID (e.g. ABC-123-XYZ)"
                value={joinId}
                onChange={e => setJoinId(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === 'Enter' && joinRoom()}
                autoFocus
              />
              <button className={styles.btnAccent} onClick={joinRoom}>Join →</button>
              <button className={styles.btnOutline} onClick={() => setShowJoin(false)}>Cancel</button>
            </div>
          </div>
        )}

        {/* Recent Rooms */}
        {rooms.length > 0 && (
          <>
            <div className={styles.sectionLabel}>Recent Sessions</div>
            <div className={styles.roomGrid}>
              {rooms.map(room => (
                <div
                  key={room._id}
                  className={styles.roomCard}
                  onClick={() => navigate(`/room/${room.roomId}`)}
                >
                  <div className={styles.roomPreview}>
                    {room.canvasSnapshot
                      ? <img src={room.canvasSnapshot} alt="preview" className={styles.roomImg} />
                      : <span className={styles.roomEmpty}>🎨</span>
                    }
                  </div>
                  <div className={styles.roomInfo}>
                    <div className={styles.roomName}>{room.name}</div>
                    <div className={styles.roomMeta}>
                      {room.roomId} · {room.host?.name === user?.name ? 'Host' : 'Participant'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}