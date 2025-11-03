const API = 'http://localhost:3001';
const userId = localStorage.getItem('user_id');
const token = localStorage.getItem('token');

function logout() {
  localStorage.clear();
  window.location.href = 'login.html';
}

// Load profile and username/email
async function loadUser() {
  const res = await fetch(`${API}/users/me`, { headers: { Authorization: `Bearer ${token}` } });
  const user = await res.json();
  document.getElementById('dashboard-username').textContent = user.username;
  document.getElementById('dashboard-useremail').textContent = user.email;
}
loadUser();

// Load skills for requests
async function loadSkills() {
  const res = await fetch(`${API}/skills`);
  const skills = await res.json();
  const select = document.getElementById('req-skill');
  skills.forEach(skill => {
    let opt = document.createElement('option');
    opt.value = skill.skill_id;
    opt.textContent = skill.skill_name;
    select.appendChild(opt);
  });
}
loadSkills();

// Request post handler
document.getElementById('request-form').onsubmit = async function(e) {
  e.preventDefault();
  document.getElementById('request-message').textContent = 'Sending...';
  const res = await fetch(`${API}/skill-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    body: JSON.stringify({
      learner_id: userId,
      skill_id: document.getElementById('req-skill').value,
      title: document.getElementById('req-title').value,
      description: document.getElementById('req-notes').value
    })
  });
  if (res.ok) {
    document.getElementById('request-message').textContent = 'Request sent!';
    loadRequests();
  } else {
    document.getElementById('request-message').textContent = 'Error sending request.';
  }
};

// Load requests
async function loadRequests() {
  const res = await fetch(`${API}/users/${userId}/requests`, { headers: { Authorization: `Bearer ${token}` } });
  const requests = await res.json();
  const list = document.getElementById('requests-list');
  list.innerHTML = '';
  requests.forEach(req => {
    const card = document.createElement('div');
    card.className = 'bg-white p-5 rounded shadow flex flex-col';
    card.innerHTML = `
      <div class="flex justify-between items-center mb-1">
        <div>
          <span class="font-bold">${req.title}</span>
          <span class="ml-2 text-gray-600">${req.status}</span>
        </div>
        ${
          req.status === "OPEN" ?
          `<button class="px-3 py-1 bg-green-500 text-white rounded" onclick="acceptRequest(${req.request_id})">Accept</button>` :
          `<span class="px-3 py-1 bg-gray-200 rounded text-sm">Accepted</span>`
        }
      </div>
      <div class="text-gray-700 mt-2">${req.description}</div>
    `;
    list.appendChild(card);
  });
}
loadRequests();

window.acceptRequest = async function(requestId) {
  let note = prompt("Enter time, date, or details for the session:");
  const res = await fetch(`${API}/accept-request`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    body: JSON.stringify({ request_id: requestId, note })
  });
  if (res.ok) {
    alert("Accepted!");
    loadNotifications();
    loadRequests();
  }
};

// Load notifications
async function loadNotifications() {
  const res = await fetch(`${API}/notifications/${userId}`, { headers: { Authorization: `Bearer ${token}` } });
  const notes = await res.json();
  const ul = document.getElementById('notifications-list');
  ul.innerHTML = '';
  notes.forEach(note => {
    const li = document.createElement('li');
    li.textContent = `${note.message} (${new Date(note.created_at).toLocaleString()})`;
    ul.appendChild(li);
  });
}
loadNotifications();

// Skill mentor directory panel
async function loadSkillsDirectory() {
  const res = await fetch(`${API}/skills-directory`);
  const skills = await res.json();
  const cont = document.getElementById('skills-directory');
  cont.innerHTML = '';
  skills.forEach(entry => {
    const card = document.createElement('div');
    card.className = 'bg-white p-4 rounded shadow w-64 ';
    card.innerHTML = `
      <div class="font-bold text-lg">${entry.skill_name}</div>
      <div class="mt-2">
        Mentors: ${entry.mentors.map(m => `<a href="#" onclick="showProfile(${m.user_id})" class="text-indigo-600 underline">${m.username}</a>`).join(', ')}
      </div>
    `;
    cont.appendChild(card);
  });
}
loadSkillsDirectory();

window.showProfile = async function(uid) {
  const res = await fetch(`${API}/users/${uid}`, { headers: { Authorization: `Bearer ${token}` } });
  const user = await res.json();
  alert(`User: ${user.username}\nSkills: ${user.skills.join(', ')}\nBio: ${user.bio}\nEmail: ${user.email}`);
};
