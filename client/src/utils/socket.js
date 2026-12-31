import { io } from 'socket.io-client';

let socket = null;

export const getSocket = () => {
  const token = localStorage.getItem('cb_token');
  if (!socket) {
    const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || 
      (process.env.NODE_ENV === 'production' ? window.location.origin : 'http://localhost:5000');
    
    socket = io(SOCKET_URL, {
      autoConnect: false,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      auth: { token },
    });
  } else {
    socket.auth = { token };
  }
  return socket;
};

export const connectSocket = () => {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
};

export const disconnectSocket = () => {
  socket?.disconnect();
  socket = null;
};