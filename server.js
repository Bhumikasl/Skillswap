// --- Imports ---
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');

// --- Server Setup ---
const app = express();
const PORT = 3001;
// IMPORTANT: Use your own secret key
const JWT_SECRET = 'ah9aH&7*K!kM$zC@n2b!E@G!qP$U%^G*'; // <--- REPLACE THIS

// --- Middleware ---
app.use(cors());
app.use(express.json());

// --- Database Connection Pool ---
const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',
    password: 'YOUR_MYSQL_PASSWORD', // <--- REPLACE THIS
    database: 'SkillSwapDB',
    connectionLimit: 10
});

// =================================================================
// JWT Verification Middleware
// =================================================================
function verifyToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; 
    if (token == null) {
        return res.status(401).json({ message: 'No token provided.' }); 
    }
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ message: 'Invalid token.' }); 
        }
        req.user = user;
        next(); 
    });
}


// --- API Endpoints ---

// --- Auth Routes (Public) ---

app.post('/register', async (req, res) => {
    const { 
        username, email, password, latitude, longitude, 
        role, qualification, skills 
    } = req.body;

    if (!username || !email || !password || !role) {
        return res.status(400).json({ message: 'Missing required fields.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Hash password
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        // 2. Insert user
        const userInsertQuery = `
            INSERT INTO Users (username, email, password_hash, latitude, longitude, role, qualification)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        const [userResult] = await connection.execute(userInsertQuery, [
            username, email, passwordHash, latitude, longitude, role, qualification
        ]);
        const newUserId = userResult.insertId;

        // 3. Insert skills
        if (skills && skills.length > 0) {
            const [existingSkills] = await connection.execute('SELECT skill_id, skill_name FROM Skills');
            const skillMap = new Map(existingSkills.map(s => [s.skill_name.toLowerCase(), s.skill_id]));
            
            const userSkillsQuery = `
                INSERT INTO UserSkills (user_id_fk, skill_id_fk, can_teach, can_learn, proficiency_level) 
                VALUES (?, ?, ?, ?, ?)
            `;

            for (const skill of skills) {
                let skillId;
                const skillNameLower = skill.name.toLowerCase();

                if (skillMap.has(skillNameLower)) {
                    skillId = skillMap.get(skillNameLower);
                } else {
                    const [newSkill] = await connection.execute('INSERT INTO Skills (skill_name) VALUES (?)', [skill.name]);
                    skillId = newSkill.insertId;
                    skillMap.set(skillNameLower, skillId);
                }
                
                const canTeach = skill.level === 'Expert';
                const canLearn = skill.level !== 'Expert';

                await connection.execute(userSkillsQuery, [newUserId, skillId, canTeach, canLearn, skill.level]);
            }
        }
        
        await connection.commit();
        res.status(201).json({ message: 'User registered successfully!', userId: newUserId });

    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Registration Error:', err.message);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Email or username already exists.' });
        }
        res.status(500).json({ message: 'Server error during registration.', error: err.message });
    } finally {
        if (connection) connection.release();
    }
});

app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: 'Email and password are required.' });
    }

    try {
        const [rows] = await pool.execute('SELECT * FROM Users WHERE email = ?', [email]);
        const user = rows[0];
        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        const payload = { userId: user.user_id, username: user.username };
        const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });

        res.status(200).json({
            message: 'Login successful!',
            token: token,
            userId: user.user_id,
            username: user.username
        });

    } catch (err) {
        console.error('Login Error:', err.message);
        res.status(500).json({ message: 'Server error during login.' });
    }
});


// --- Protected API Routes (Need Token) ---

app.get('/profile', verifyToken, async (req, res) => {
    try {
        const userId = req.user.userId; 

        // 1. Get user details
        const [userRows] = await pool.execute(
            'SELECT user_id, username, email, role, qualification, points FROM Users WHERE user_id = ?', 
            [userId]
        );
        const userProfile = userRows[0];

        if (!userProfile) {
            return res.status(404).json({ message: 'User not found.' });
        }

        // 2. Get user's skills
        const [skillRows] = await pool.execute(
            `SELECT s.skill_name, us.proficiency_level 
             FROM UserSkills us
             JOIN Skills s ON us.skill_id_fk = s.skill_id
             WHERE us.user_id_fk = ?`,
            [userId]
        );

        // 3. Combine and send
        userProfile.skills = skillRows;
        res.status(200).json(userProfile);

    } catch (err) {
        console.error('Profile Error:', err.message);
        res.status(500).json({ message: 'Server error fetching profile.' });
    }
});

app.get('/skill-requests', verifyToken, async (req, res) => {
    try {
        const userId = req.user.userId; 

        const query = `
            SELECT 
                sr.request_id, 
                sr.title, 
                sr.description, 
                sr.post_date,
                s.skill_name, 
                u.username AS learner_name
            FROM SkillRequests sr
            JOIN Skills s ON sr.skill_id_fk = s.skill_id
            JOIN Users u ON sr.learner_user_id_fk = u.user_id
            WHERE sr.status = 'OPEN' AND sr.learner_user_id_fk != ?
            ORDER BY sr.post_date DESC
        `;
        
        const [requests] = await pool.execute(query, [userId]);
        res.status(200).json(requests);

    } catch (err) {
        console.error('Get Requests Error:', err.message);
        res.status(500).json({ message: 'Server error fetching skill requests.' });
    }
});

app.post('/skill-requests', verifyToken, async (req, res) => {
    const { skillId, title, description } = req.body;
    const learnerId = req.user.userId; 

    if (!skillId || !title) {
        return res.status(400).json({ message: 'Skill and title are required.' });
    }

    try {
        await pool.execute(
            'CALL SP_CreateSkillRequest(?, ?, ?, ?)',
            [learnerId, skillId, title, description]
        );
        res.status(201).json({ message: 'Skill request created successfully!' });

    } catch (err) {
        console.error('Post Request Error:', err.message);
        res.status(500).json({ message: 'Server error posting request.' });
    }
});

// =================================================================
// NEW: Create a Session Offer (Mentor offers to teach)
// =================================================================
app.post('/offers', verifyToken, async (req, res) => {
    const { requestId } = req.body; // The ID of the request they clicked on
    const mentorId = req.user.userId; // The ID of the logged-in mentor

    if (!requestId) {
        return res.status(400).json({ message: 'Request ID is required.' });
    }

    try {
        // Insert a new 'PENDING' offer into the table.
        // The UNIQUE KEY in our database (unique_request_mentor) will automatically
        // prevent a mentor from offering on the same request twice.
        const query = `
            INSERT INTO SessionOffers (request_id_fk, mentor_user_id_fk, offer_status)
            VALUES (?, ?, 'PENDING')
        `;
        
        await pool.execute(query, [requestId, mentorId]);

        // TODO: In a real app, you'd also insert a Notification for the learner here.

        res.status(201).json({ message: 'Offer sent successfully!' });

    } catch (err) {
        // Check for the 'duplicate entry' error
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'You have already made an offer for this request.' });
        }
        console.error('Create Offer Error:', err.message);
        res.status(500).json({ message: 'Server error creating offer.' });
    }
});


// --- Start Server ---
app.listen(PORT, () => {
    console.log(`Server listening at http://localhost:${PORT}`);
});

