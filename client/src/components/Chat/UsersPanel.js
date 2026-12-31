import React from 'react';
import styles from './Panel.module.css';

export default function UsersPanel({ users, currentUserId }) {
  return (
    <div className={styles.panel}>
      <div className={styles.userList}>
        {users.length === 0 && <div className={styles.empty}>No users online</div>}
        {users.map((u, i) => (
          <div key={u.socketId || i} className={styles.userItem}>
            <div className={styles.userAvatar} style={{ background: u.color }}>
              {u.name?.charAt(0)?.toUpperCase()}
            </div>
            <div className={styles.userInfo}>
              <div className={styles.userName}>
                {u.name} {u.userId === currentUserId && <span className={styles.youTag}>(You)</span>}
              </div>
              <div className={styles.userRole}>{u.role}</div>
            </div>
            <div className={styles.onlineDot} />
          </div>
        ))}
      </div>
    </div>
  );
}