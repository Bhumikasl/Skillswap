import React, { useState, useEffect } from 'react';
import io from 'socket.io-client';
import Login from './components/login';
import Register from './components/register';
import Dashboard from './components/dashboard';
import Profile from './components/Profile';
import GroupRoom from './components/GroupRoom';

const socket = io('http://localhost:5000');

function App() {
  const [notifications, setNotifications] = useState([]);
  const [user, setUser] = useState(null);

  useEffect(() => {
    socket.on('receive_notification', (data) => {
      setNotifications(prev => [...prev, data.text]);
    });
  }, []);

  return (
    <div>
      <h1>Skill Swap Platform</h1>
      {!user ? (
        <>
          <Register onRegister={setUser} />
          <Login onLogin={setUser} />
        </>
      ) : (
        <>
          <Dashboard user={user} socket={socket} />
          <Profile user={user} />
          <GroupRoom />
          <div>
            <h2>Notifications</h2>
            <ul>
              {notifications.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

export default App;
