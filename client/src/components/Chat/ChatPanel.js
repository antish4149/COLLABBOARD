import React, { useState, useEffect, useRef } from 'react';
import styles from './Panel.module.css';

export default function ChatPanel({ messages, onSend, currentUser }) {
  const [text, setText] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = () => {
    if (!text.trim()) return;
    onSend(text.trim());
    setText('');
  };

  const formatTime = (ts) => {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.messages}>
        {messages.length === 0 && (
          <div className={styles.empty}>No messages yet. Say hello! 👋</div>
        )}
        {messages.map((msg, i) => {
          const isOwn = msg.senderId === currentUser?.id || msg.senderName === currentUser?.name;
          return (
            <div key={msg.id || i} className={`${styles.msg} ${isOwn ? styles.own : ''}`}>
              {!isOwn && <div className={styles.msgName} style={{ color: msg.senderColor || 'var(--accent)' }}>{msg.senderName}</div>}
              <div className={styles.msgBubble}>{msg.text}</div>
              <div className={styles.msgTime}>{formatTime(msg.timestamp)}</div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      <div className={styles.inputRow}>
        <input
          className={styles.input}
          placeholder="Type a message..."
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSend()}
          maxLength={500}
        />
        <button className={styles.sendBtn} onClick={handleSend}>➤</button>
      </div>
    </div>
  );
}