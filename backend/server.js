// --- Imports ---
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path'); // For serving static files
const http = require('http'); // <-- NEW: Add http
const { Server } = require("socket.io"); // <-- NEW: Add socket.io

// --- Server Setup ---
const app = express();
const PORT = 3001;
const server = http.createServer(app); // <-- NEW: Create HTTP server
const io = new Server(server, { // <-- NEW: Init socket.io
    cors: {
        origin: "*", // Allow all origins for simplicity
        methods: ["GET", "POST"]
    }
});

// !! IMPORTANT: Use your own secret key
const JWT_SECRET = 'd0419ea72934b14295016842cf1a4d47069fa3d0d5503a4e65663769202f4bd1'; // <--- REPLACE THIS

// --- Middleware ---
app.use(cors()); // Allow requests
app.use(express.json()); // Parse JSON request bodies

// --- Serve Static Frontend Files ---
const frontendPath = path.join(__dirname, '../frontend');
app.use(express.static(frontendPath));

// --- Database Connection ---
const dbConfig = {
    host: 'localhost',
    user: 'root',
    password: 'sonu', // <--- !! REPLACE THIS with your real password
    database: 'SkillSwapDB',
    multipleStatements: true // <-- ★★★ THIS IS THE FIX ★★★
};
const pool = mysql.createPool(dbConfig);


// --- API Endpoints ---

// --- 1. Authentication Middleware (To protect routes) ---
const verifyToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
        return res.status(401).json({ message: 'No token provided.' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ message: 'Invalid token.' });
        }
        req.userId = user.userId; // Add the userId to the request object
        req.username = user.username;
        next(); // Move to the next function
    });
};


// --- 2. Auth Routes (Public) ---

/**
 * POST /register
 * Registers a new user and adds their skills.
 */
app.post('/register', async (req, res) => {
    const { 
        username, 
        email, 
        password, 
        latitude, 
        longitude, 
        role,
        qualification,
        skills // Array of { name: 'skill', level: 'level' }
    } = req.body;

    if (!username || !email || !password || !role || !qualification) {
        return res.status(400).json({ message: 'Missing required fields.' });
    }

    let connection; 

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        // Insert into Users table
        const userInsertQuery = `
            INSERT INTO Users (username, email, password_hash, latitude, longitude, role, qualification)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        const [userResult] = await connection.execute(userInsertQuery, [
            username, email, passwordHash, latitude, longitude, role, qualification
        ]);

        const newUserId = userResult.insertId;

        // Handle skills insertion
        if (skills && skills.length > 0) {
            // Get all skill names from the DB to check which ones exist
            const [existingSkills] = await connection.execute('SELECT skill_id, skill_name FROM Skills');
            const skillMap = new Map(existingSkills.map(s => [s.skill_name.toLowerCase(), s.skill_id]));
            
            const userSkillsQuery = `
                INSERT INTO UserSkills (user_id_fk, skill_id_fk, can_teach, can_learn, proficiency_level) 
                VALUES (?, ?, ?, ?, ?)
            `;

            for (const skill of skills) {
                let skillId;
                const skillNameLower = skill.name.toLowerCase();

                // 7a. Check if skill exists
                if (skillMap.has(skillNameLower)) {
                    skillId = skillMap.get(skillNameLower);
                } else {
                    // 7b. If not, create it
                    const [newSkill] = await connection.execute(
                        'INSERT INTO Skills (skill_name) VALUES (?)', 
                        [skill.name]
                    );
                    skillId = newSkill.insertId;
                    skillMap.set(skillNameLower, skillId); 
                }
                
                // 7c. Insert into UserSkills
                const canTeach = true; // All registered skills are teachable
                const canLearn = skill.level !== 'Expert';

                await connection.execute(userSkillsQuery, [
                    newUserId, skillId, canTeach, canLearn, skill.level
                ]);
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

/**
 * POST /login
 * Logs a user in and returns a JWT.
 */
app.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ message: 'Email and password are required.' });
    }

    try {
        // Find user by email
        const [rows] = await pool.execute('SELECT * FROM Users WHERE email = ?', [email]);
        const user = rows[0];
        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        // Compare password
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        // Create JWT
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


// --- 3. Protected Dashboard Routes ---

/**
 * GET /profile
 * Gets the logged-in user's FULL profile data.
 */
app.get('/profile', verifyToken, async (req, res) => {
    try {
        // Get User details
        const [userRows] = await pool.execute(
            'SELECT username, email, points, role, qualification FROM Users WHERE user_id = ?', 
            [req.userId]
        );
        
        if (userRows.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Get User skills
        const [skillRows] = await pool.execute(`
            SELECT s.skill_name, us.proficiency_level 
            FROM UserSkills us
            JOIN Skills s ON us.skill_id_fk = s.skill_id
            WHERE us.user_id_fk = ?
        `, [req.userId]);

        res.status(200).json({
            ...userRows[0], // Includes username, email, points, role, qualification
            skills: skillRows
        });

    } catch (err) {
        console.error('Profile Error:', err.message);
        res.status(500).json({ message: 'Server error fetching profile.' });
    }
});

/**
 * GET /skills
 * Gets a list of all available skills for the dropdown.
 */
app.get('/skills', verifyToken, async (req, res) => {
    try {
        const [skills] = await pool.execute('SELECT skill_id, skill_name FROM Skills ORDER BY skill_name');
        res.status(200).json(skills);
    } catch (err) {
        console.error('Get Skills Error:', err.message);
        res.status(500).json({ message: 'Server error fetching skills.' });
    }
});

/**
 * GET /skill-requests
 * Gets all OPEN requests from OTHER users.
 */
app.get('/skill-requests', verifyToken, async (req, res) => {
    try {
        const query = `
            SELECT 
                sr.request_id, sr.title, sr.description, sr.post_date,
                s.skill_name, u.username AS learner_name
            FROM SkillRequests sr
            JOIN Skills s ON sr.skill_id_fk = s.skill_id
            JOIN Users u ON sr.learner_user_id_fk = u.user_id
            WHERE sr.status = 'OPEN' AND sr.learner_user_id_fk != ?
            ORDER BY sr.post_date DESC
        `;
        const [requests] = await pool.execute(query, [req.userId]);
        res.status(200).json(requests);
    } catch (err) {
        console.error('Get Requests Error:', err.message);
        res.status(500).json({ message: 'Server error fetching requests.' });
    }
});

/**
 * POST /skill-requests
 * Posts a new skill request from the logged-in user.
 */
app.post('/skill-requests', verifyToken, async (req, res) => {
    const { skillName, title, description } = req.body;
    const learnerId = req.userId;

    if (!skillName || !title) {
        return res.status(400).json({ message: 'Skill and title are required.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        let skillId;
        const skillNameLower = skillName.toLowerCase();

        // Check if skill exists
        const [rows] = await connection.execute('SELECT skill_id FROM Skills WHERE skill_name = ?', [skillName]);
        
        if (rows.length > 0) {
            skillId = rows[0].skill_id;
        } else {
            // If not, create it
            const [newSkill] = await connection.execute('INSERT INTO Skills (skill_name) VALUES (?)', [skillName]);
            skillId = newSkill.insertId;
        }

        // Call the stored procedure
        await connection.execute(
            'CALL SP_CreateSkillRequest(?, ?, ?, ?)',
            [learnerId, skillId, title, description]
        );
        
        await connection.commit();
        res.status(201).json({ message: 'Request posted successfully!' });

    } catch (err) {
        if (connection) await connection.rollback();
        console.error('Post Request Error:', err.message);
        res.status(500).json({ message: 'Server error posting request.' });
    } finally {
        if (connection) connection.release();
    }
});

/**
 * GET /my-requests
 * Gets the logged-in user's requests AND any offers on them.
 * THIS IS THE FIX: Added sr.status to the SELECT
 */
app.get('/my-requests', verifyToken, async (req, res) => {
    try {
        // Get all of the user's requests (OPEN or ACCEPTED)
        const requestQuery = `
            SELECT sr.request_id, sr.title, s.skill_name, sr.status
            FROM SkillRequests sr
            JOIN Skills s ON sr.skill_id_fk = s.skill_id
            WHERE sr.learner_user_id_fk = ? AND sr.status IN ('OPEN', 'ACCEPTED')
        `;
        const [requests] = await pool.execute(requestQuery, [req.userId]);

        // Get all relevant offers for those requests
        const offersQuery = `
            SELECT 
                so.offer_id, so.request_id_fk, so.offer_date, so.offer_status,
                u.username AS mentor_name
            FROM SessionOffers so
            JOIN Users u ON so.mentor_user_id_fk = u.user_id
            WHERE so.request_id_fk IN (
                SELECT request_id FROM SkillRequests WHERE learner_user_id_fk = ?
            ) AND so.offer_status IN ('PENDING', 'ACCEPTED')
        `;
        const [offers] = await pool.execute(offersQuery, [req.userId]);

        // Combine them
        const response = requests.map(request => {
            return {
                ...request,
                // Find PENDING offers for this request
                offers: offers.filter(offer => 
                    offer.request_id_fk === request.request_id && 
                    offer.offer_status === 'PENDING'
                ),
                // Find the one ACCEPTED offer for this request
                accepted_offer: offers.find(offer => 
                    offer.request_id_fk === request.request_id && 
                    offer.offer_status === 'ACCEPTED'
                )
            };
        });

        res.status(200).json(response);

    } catch (err) {
        console.error('My Requests Error:', err.message);
        res.status(500).json({ message: 'Server error fetching your requests.' });
    }
});

/**
 * POST /offers
 * Creates a 'PENDING' offer from a mentor for a request.
 */
app.post('/offers', verifyToken, async (req, res) => {
    const { requestId } = req.body;
    const mentorId = req.userId;

    if (!requestId) {
        return res.status(400).json({ message: 'Request ID is required.' });
    }

    try {
        // Check if user is offering on their own request
        const [reqRows] = await pool.execute(
            'SELECT learner_user_id_fk FROM SkillRequests WHERE request_id = ?',
            [requestId]
        );
        if (reqRows.length > 0 && reqRows[0].learner_user_id_fk === mentorId) {
            return res.status(400).json({ message: "You can't offer on your own request." });
        }

        // Insert the new offer
        const insertQuery = `
            INSERT INTO SessionOffers (request_id_fk, mentor_user_id_fk, offer_status)
            VALUES (?, ?, 'PENDING')
        `;
        
        await pool.execute(insertQuery, [requestId, mentorId]);

        res.status(201).json({ message: 'Offer sent successfully!' });
        
    } catch (err) {
        console.error('Send Offer Error:', err.message);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'You have already offered on this request.' });
        }
        res.status(500).json({ message: 'Server error sending offer.' });
    }
});

/**
 * POST /accept-offer
 * The learner accepts an offer.
 */
app.post('/accept-offer', verifyToken, async (req, res) => {
    const { offerId } = req.body;
    const learnerId = req.userId;

    // We'll generate a fake start time and meeting link for now
    const startTime = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now
    const meetingLink = 'https://meet.google.com/new';

    try {
        // Check if the offer belongs to a request made by the logged-in user
        const [offerRows] = await pool.execute(`
            SELECT so.offer_id
            FROM SessionOffers so
            JOIN SkillRequests sr ON so.request_id_fk = sr.request_id
            WHERE so.offer_id = ? AND sr.learner_user_id_fk = ? AND so.offer_status = 'PENDING'
        `, [offerId, learnerId]);

        if (offerRows.length === 0) {
            return res.status(403).json({ message: 'This is not your offer to accept.' });
        }

        // Call the stored procedure to accept the offer
        await pool.execute(
            'CALL SP_AcceptSessionOffer(?, ?, ?)',
            [offerId, startTime, meetingLink]
        );
        
        res.status(200).json({ message: 'Offer accepted and session created!' });
        
    } catch (err) {
        console.error('Accept Offer Error:', err.message);
        res.status(500).json({ message: 'Server error accepting offer.' });
    }
});

/**
 * GET /community
 * Gets a list of all OTHER users and their all_skills.
 */
app.get('/community', verifyToken, async (req, res) => {
    try {
        const query = `
            SELECT 
                u.user_id, u.username, u.role, u.qualification,
                (
                    SELECT GROUP_CONCAT(s.skill_name SEPARATOR ', ')
                    FROM UserSkills us
                    JOIN Skills s ON us.skill_id_fk = s.skill_id
                    WHERE us.user_id_fk = u.user_id 
                ) AS all_skills
            FROM Users u
            WHERE u.user_id != ?
            ORDER BY u.username;
        `;
        const [users] = await pool.execute(query, [req.userId]);
        res.status(200).json(users);
        
    } catch (err) {
        console.error('Community Error:', err.message);
        res.status(500).json({ message: 'Server error fetching community.' });
    }
});


// --- 4. NEW: Chat Endpoints and Sockets ---

/**
 * GET /messages/:receiverId
 * Gets the chat history between the logged-in user and another user.
 */
app.get('/messages/:receiverId', verifyToken, async (req, res) => {
    const senderId = req.userId;
    const receiverId = req.params.receiverId;

    try {
        const query = `
            SELECT sender_id_fk, receiver_id_fk, content, sent_at
            FROM Messages
            WHERE (sender_id_fk = ? AND receiver_id_fk = ?)
               OR (sender_id_fk = ? AND receiver_id_fk = ?)
            ORDER BY sent_at ASC;
        `;
        const [messages] = await pool.execute(query, [senderId, receiverId, receiverId, senderId]);
        res.status(200).json(messages);
    } catch (err) {
        console.error('Fetch Messages Error:', err.message);
        res.status(500).json({ message: 'Server error fetching messages.' });
    }
});

/**
 * NEW: Socket.io Connection Handling
 */
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // 1. User joins a room based on their own user ID
    socket.on('join_room', (userId) => {
        socket.join(userId);
        console.log(`User ${userId} joined room ${userId}`);
    });

    // 2. Listen for a new message
    socket.on('send_message', async (data) => {
        const { senderId, receiverId, content } = data;

        try {
            // 2a. Save message to database
            const insertQuery = `
                INSERT INTO Messages (sender_id_fk, receiver_id_fk, content)
                VALUES (?, ?, ?)
            `;
            const [result] = await pool.execute(insertQuery, [senderId, receiverId, content]);
            
            // 2b. Prepare the message object to send back
            const message = {
                message_id: result.insertId,
                sender_id_fk: senderId,
                receiver_id_fk: receiverId,
                content: content,
                sent_at: new Date().toISOString()
            };

            // 2c. Send the message to the recipient's room
            io.to(receiverId).emit('receive_message', message);
            // 2d. Send the message back to the sender's room (so their UI updates)
            io.to(senderId).emit('receive_message', message);

        } catch (err) {
            console.error('Socket Send Message Error:', err.message);
        }
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});


// --- 5. Root Route ---
app.get('/', (req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
});


// --- Start Server ---
// OLD: app.listen(PORT, () => {
// NEW: Use server.listen
server.listen(PORT, () => {
    console.log(`Server listening at http://localhost:${PORT}`);
    console.log(`Your website is now running at: http://localhost:${PORT}`);
});