import React, { useRef, useState } from 'react';
import styles from './Panel.module.css';

export default function FilesPanel({ onUpload }) {
  const inputRef = useRef(null);
  const [files, setFiles] = useState([]);

  const handleChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    onUpload(file);
    setFiles(prev => [...prev, { name: file.name, type: file.type, size: file.size }]);
    e.target.value = '';
  };

  const formatSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  };

  return (
    <div className={styles.panel}>
      <div className={styles.filesContent}>
        <div className={styles.uploadZone} onClick={() => inputRef.current?.click()}>
          <div className={styles.uploadIcon}>📎</div>
          <div className={styles.uploadText}>Click to upload</div>
          <div className={styles.uploadSub}>PNG, JPG, PDF supported</div>
        </div>
        <input ref={inputRef} type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={handleChange} />

        {files.length > 0 && (
          <div className={styles.filesList}>
            <div className={styles.filesLabel}>Uploaded files</div>
            {files.map((f, i) => (
              <div key={i} className={styles.fileItem}>
                <span className={styles.fileIcon}>{f.type.startsWith('image/') ? '🖼️' : '📄'}</span>
                <div className={styles.fileInfo}>
                  <div className={styles.fileName}>{f.name}</div>
                  <div className={styles.fileSize}>{formatSize(f.size)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}