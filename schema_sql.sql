-- =====================================================================
-- Database Creation
-- =====================================================================
DROP DATABASE IF EXISTS SkillSwapDB;
CREATE DATABASE SkillSwapDB;
USE SkillSwapDB;

-- =====================================================================
-- I. Table Creation (DDL)
-- =====================================================================

-- 1. Users Table
-- !! UPDATED with role and qualification directly in the table !!
DROP TABLE IF EXISTS Users;
CREATE TABLE Users (
    user_id INT PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash CHAR(60) NOT NULL, -- For hashed passwords
    bio TEXT,
    role ENUM('Student', 'Teacher', 'Employee', 'Other'), -- <-- ADDED HERE
    qualification VARCHAR(100),                      -- <-- ADDED HERE
    points INT DEFAULT 0,
    registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    latitude DECIMAL(10, 8), -- For "Smart Notifications"
    longitude DECIMAL(11, 8) -- For "Smart Notifications"
);

-- 2. Skills Table
DROP TABLE IF EXISTS Skills;
CREATE TABLE Skills (
    skill_id INT PRIMARY KEY AUTO_INCREMENT,
    skill_name VARCHAR(100) UNIQUE NOT NULL
);

-- 3. UserSkills Table (Many-to-Many)
DROP TABLE IF EXISTS UserSkills;
CREATE TABLE UserSkills (
    user_skill_id INT PRIMARY KEY AUTO_INCREMENT,
    user_id_fk INT NOT NULL,
    skill_id_fk INT NOT NULL,
    can_teach BOOLEAN DEFAULT FALSE,
    can_learn BOOLEAN DEFAULT FALSE,
    proficiency_level ENUM('Beginner', 'Intermediate', 'Expert') DEFAULT 'Intermediate',
    FOREIGN KEY (user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (skill_id_fk) REFERENCES Skills(skill_id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_skill (user_id_fk, skill_id_fk)
);

-- 4. SkillRequests Table
DROP TABLE IF EXISTS SkillRequests;
CREATE TABLE SkillRequests (
    request_id INT PRIMARY KEY AUTO_INCREMENT,
    learner_user_id_fk INT NOT NULL,
    skill_id_fk INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    status ENUM('OPEN', 'PENDING_ACCEPTANCE', 'ACCEPTED', 'COMPLETED', 'CANCELLED') DEFAULT 'OPEN',
    post_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (learner_user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (skill_id_fk) REFERENCES Skills(skill_id) ON DELETE CASCADE
);

-- 5. SessionOffers Table
DROP TABLE IF EXISTS SessionOffers;
CREATE TABLE SessionOffers (
    offer_id INT PRIMARY KEY AUTO_INCREMENT,
    request_id_fk INT NOT NULL,
    mentor_user_id_fk INT NOT NULL,
    offer_status ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN') DEFAULT 'PENDING',
    offer_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id_fk) REFERENCES SkillRequests(request_id) ON DELETE CASCADE,
    FOREIGN KEY (mentor_user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_request_mentor (request_id_fk, mentor_user_id_fk)
);

-- 6. LearningSessions Table
DROP TABLE IF EXISTS LearningSessions;
CREATE TABLE LearningSessions (
    session_id INT PRIMARY KEY AUTO_INCREMENT,
    mentor_user_id_fk INT NOT NULL,
    skill_id_fk INT NOT NULL,
    session_type ENUM('ONE_ON_ONE', 'GROUP') NOT NULL,
    title VARCHAR(255), -- Title for Group Rooms
    start_time DATETIME NOT NULL,
    end_time DATETIME NOT NULL,
    meeting_link VARCHAR(255),
    is_completed BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (mentor_user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (skill_id_fk) REFERENCES Skills(skill_id) ON DELETE CASCADE
);

-- 7. SessionParticipants Table (Many-to-Many)
DROP TABLE IF EXISTS SessionParticipants;
CREATE TABLE SessionParticipants (
    participant_id INT PRIMARY KEY AUTO_INCREMENT,
    session_id_fk INT NOT NULL,
    user_id_fk INT NOT NULL, -- The learner
    request_id_fk INT NULL, -- Link to original request (if 1-on-1)
    FOREIGN KEY (session_id_fk) REFERENCES LearningSessions(session_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (request_id_fk) REFERENCES SkillRequests(request_id) ON DELETE SET NULL,
    UNIQUE KEY unique_session_user (session_id_fk, user_id_fk)
);

-- 8. SessionRatings Table
DROP TABLE IF EXISTS SessionRatings;
CREATE TABLE SessionRatings (
    rating_id INT PRIMARY KEY AUTO_INCREMENT,
    session_id_fk INT NOT NULL,
    learner_user_id_fk INT NOT NULL,
    rating TINYINT CHECK (rating >= 1 AND rating <= 5),
    review TEXT,
    rating_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id_fk) REFERENCES LearningSessions(session_id) ON DELETE CASCADE,
    FOREIGN KEY (learner_user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_session_learner_rating (session_id_fk, learner_user_id_fk)
);

-- 9. ProgressTracker Table (For Feature #5)
DROP TABLE IF EXISTS ProgressTracker;
CREATE TABLE ProgressTracker (
    progress_id INT PRIMARY KEY AUTO_INCREMENT,
    user_id_fk INT NOT NULL,
    skill_id_fk INT NOT NULL,
    sessions_completed INT DEFAULT 0,
    total_time_minutes INT DEFAULT 0,
    last_session_date DATE,
    streak_days INT DEFAULT 0, -- Duolingo-style streak
    FOREIGN KEY (user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (skill_id_fk) REFERENCES Skills(skill_id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_skill_progress (user_id_fk, skill_id_fk)
);

-- 10. PremiumContent Table (Points Shop)
DROP TABLE IF EXISTS PremiumContent;
CREATE TABLE PremiumContent (
    content_id INT PRIMARY KEY AUTO_INCREMENT,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    cost_points INT NOT NULL,
    content_url VARCHAR(255)
);

-- 11. ContentPurchases Table (Many-to-Many)
DROP TABLE IF EXISTS ContentPurchases;
CREATE TABLE ContentPurchases (
    purchase_id INT PRIMARY KEY AUTO_INCREMENT,
    user_id_fk INT NOT NULL,
    content_id_fk INT NOT NULL,
    purchase_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (content_id_fk) REFERENCES PremiumContent(content_id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_content (user_id_fk, content_id_fk)
);

-- 12. Messages Table (Personal Chat)
DROP TABLE IF EXISTS Messages;
CREATE TABLE Messages (
    message_id INT PRIMARY KEY AUTO_INCREMENT,
    sender_id_fk INT NOT NULL,
    receiver_id_fk INT NOT NULL,
    content TEXT NOT NULL,
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_read BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (sender_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE
);

-- 13. Notifications Table (For Smart Notifications & In-App Alerts)
DROP TABLE IF EXISTS Notifications;
CREATE TABLE Notifications (
    notification_id INT PRIMARY KEY AUTO_INCREMENT,
    user_id_fk INT NOT NULL, -- The user to notify
    message VARCHAR(255) NOT NULL,
    link_url VARCHAR(255), -- e.g., link to a request or session
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id_fk) REFERENCES Users(user_id) ON DELETE CASCADE
);

-- =====================================================================
-- II. Stored Procedures and Functions
-- =====================================================================

DELIMITER //

-- 1. Procedure: Create a Skill Request and Find Mentors
DROP PROCEDURE IF EXISTS SP_CreateSkillRequest;
CREATE PROCEDURE SP_CreateSkillRequest(
    IN p_learner_id INT,
    IN p_skill_id INT,
    IN p_title VARCHAR(255),
    IN p_description TEXT
)
BEGIN
    DECLARE v_request_id INT;

    -- 1. Insert the skill request
    INSERT INTO SkillRequests (learner_user_id_fk, skill_id_fk, title, description, status)
    VALUES (p_learner_id, p_skill_id, p_title, p_description, 'OPEN');
    
    SET v_request_id = LAST_INSERT_ID();

    -- 2. Find matching mentors and insert SessionOffers
    INSERT INTO SessionOffers (request_id_fk, mentor_user_id_fk, offer_status)
    SELECT
        v_request_id,
        us.user_id_fk,
        'PENDING'
    FROM UserSkills us
    WHERE us.skill_id_fk = p_skill_id
      AND us.can_teach = TRUE
      AND us.user_id_fk != p_learner_id; -- Don't offer to the learner themselves

    -- 3. Create notifications for all found mentors
    INSERT INTO Notifications (user_id_fk, message, link_url)
    SELECT
        us.user_id_fk,
        CONCAT('You have a new skill request for "', p_title, '"!'),
        CONCAT('/requests/', v_request_id)
    FROM UserSkills us
    WHERE us.skill_id_fk = p_skill_id
      AND us.can_teach = TRUE
      AND us.user_id_fk != p_learner_id;

END //

-- 2. Procedure: Accept a Session Offer (Gamification Core)
DROP PROCEDURE IF EXISTS SP_AcceptSessionOffer;
CREATE PROCEDURE SP_AcceptSessionOffer (
    IN p_offer_id INT,
    IN p_start_time DATETIME,
    IN p_meeting_link VARCHAR(255)
)
BEGIN
    DECLARE v_mentor_id INT;
    DECLARE v_request_id INT;
    DECLARE v_skill_id INT;
    DECLARE v_learner_id INT;
    DECLARE v_session_id INT;
    DECLARE v_mentor_username VARCHAR(50);
    DECLARE v_learner_username VARCHAR(50);

    START TRANSACTION;

    -- 1. Get offer details
    SELECT 
        so.mentor_user_id_fk, so.request_id_fk, sr.skill_id_fk, sr.learner_user_id_fk
    INTO 
        v_mentor_id, v_request_id, v_skill_id, v_learner_id
    FROM SessionOffers so
    JOIN SkillRequests sr ON so.request_id_fk = sr.request_id
    WHERE so.offer_id = p_offer_id AND so.offer_status = 'PENDING'
    FOR UPDATE;

    IF v_mentor_id IS NULL THEN
        ROLLBACK;
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Offer not found or already processed.';
    END IF;

    -- 2. Update the accepted offer
    UPDATE SessionOffers SET offer_status = 'ACCEPTED' WHERE offer_id = p_offer_id;

    -- 3. Withdraw all other offers for this request
    UPDATE SessionOffers
    SET offer_status = 'WITHDRAWN'
    WHERE request_id_fk = v_request_id AND offer_id != p_offer_id;

    -- 4. Update the original request status
    UPDATE SkillRequests SET status = 'ACCEPTED' WHERE request_id = v_request_id;

    -- 5. Award +20 points to the mentor
    UPDATE Users SET points = points + 20 WHERE user_id = v_mentor_id;

    -- 6. Create the 1-on-1 Learning Session
    INSERT INTO LearningSessions (mentor_user_id_fk, skill_id_fk, session_type, start_time, end_time, meeting_link)
    VALUES (v_mentor_id, v_skill_id, 'ONE_ON_ONE', p_start_time, DATE_ADD(p_start_time, INTERVAL 1 HOUR), p_meeting_link);
    
    SET v_session_id = LAST_INSERT_ID();

    -- 7. Add the learner as a participant
    INSERT INTO SessionParticipants (session_id_fk, user_id_fk, request_id_fk)
    VALUES (v_session_id, v_learner_id, v_request_id);

    -- 8. Notify both parties
    SELECT username INTO v_mentor_username FROM Users WHERE user_id = v_mentor_id;
    SELECT username INTO v_learner_username FROM Users WHERE user_id = v_learner_id;

    INSERT INTO Notifications (user_id_fk, message, link_url)
    VALUES (v_mentor_id, CONCAT(v_learner_username, ' accepted your offer! Your session is scheduled.'), CONCAT('/sessions/', v_session_id)),
           (v_learner_id, CONCAT('Your session with ', v_mentor_username, ' is confirmed!'), CONCAT('/sessions/', v_session_id));

    COMMIT;
END //

-- 3. Procedure: Purchase Premium Content (Points Shop)
DROP PROCEDURE IF EXISTS SP_PurchaseContent;
CREATE PROCEDURE SP_PurchaseContent (
    IN p_user_id INT,
    IN p_content_id INT
)
BEGIN
    DECLARE v_user_points INT;
    DECLARE v_content_cost INT;

    START TRANSACTION;

    SELECT points INTO v_user_points FROM Users WHERE user_id = p_user_id FOR UPDATE;
    SELECT cost_points INTO v_content_cost FROM PremiumContent WHERE content_id = p_content_id;

    IF v_user_points >= v_content_cost THEN
        -- 1. Deduct points
        UPDATE Users SET points = points - v_content_cost WHERE user_id = p_user_id;
        
        -- 2. Log the purchase
        INSERT INTO ContentPurchases (user_id_fk, content_id_fk)
        VALUES (p_user_id, p_content_id);
        
        COMMIT;
    ELSE
        ROLLBACK;
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Not enough points to purchase this item.';
    END IF;
END //

-- 4. Function: Get Mentor's Average Rating
DROP FUNCTION IF EXISTS FN_GetMentorAvgRating;
CREATE FUNCTION FN_GetMentorAvgRating (
    p_mentor_id INT
)
RETURNS DECIMAL(3, 2)
READS SQL DATA
BEGIN
    DECLARE avg_rating DECIMAL(3, 2);

    SELECT AVG(r.rating)
    INTO avg_rating
    FROM SessionRatings r
    JOIN LearningSessions s ON r.session_id_fk = s.session_id
    WHERE s.mentor_user_id_fk = p_mentor_id;

    RETURN IFNULL(avg_rating, 0.00);
END //

DELIMITER ;

-- =====================================================================
-- III. Triggers
-- =====================================================================

DELIMITER //

-- 1. Trigger: Update Progress Tracker (Feature #5)
DROP TRIGGER IF EXISTS TR_AfterSessionCompleted;
CREATE TRIGGER TR_AfterSessionCompleted
AFTER INSERT ON SessionRatings
FOR EACH ROW
BEGIN
    DECLARE v_learner_id INT;
    DECLARE v_skill_id INT;
    DECLARE v_session_minutes INT;
    DECLARE v_last_date DATE;

    SET v_learner_id = NEW.learner_user_id_fk;

    -- 1. Get session details (Skill, Duration)
    SELECT 
        s.skill_id_fk, 
        TIMESTAMPDIFF(MINUTE, s.start_time, s.end_time)
    INTO 
        v_skill_id, v_session_minutes
    FROM LearningSessions s
    WHERE s.session_id = NEW.session_id_fk;
    
    -- 2. Get learner's last progress date for this skill
    SELECT last_session_date
    INTO v_last_date
    FROM ProgressTracker
    WHERE user_id_fk = v_learner_id AND skill_id_fk = v_skill_id;

    -- 3. Update or Insert ProgressTracker record
    INSERT INTO ProgressTracker (
        user_id_fk, skill_id_fk, sessions_completed, 
        total_time_minutes, last_session_date, streak_days
    )
    VALUES (
        v_learner_id, v_skill_id, 1, 
        v_session_minutes, CURDATE(), 1
    )
    ON DUPLICATE KEY UPDATE
        sessions_completed = sessions_completed + 1,
        total_time_minutes = total_time_minutes + v_session_minutes,
        streak_days = CASE
            -- Streak continued: last session was yesterday
            WHEN DATEDIFF(CURDATE(), last_session_date) = 1 THEN streak_days + 1
            -- Streak broken: last session was before yesterday
            WHEN DATEDIFF(CURDATE(), last_session_date) > 1 THEN 1
            -- Same day: multiple sessions, don't change streak
            ELSE streak_days
        END,
        last_session_date = CURDATE(); -- Always update last session date
        
    -- 4. Mark the session as completed
    UPDATE LearningSessions 
    SET is_completed = TRUE 
    WHERE session_id = NEW.session_id_fk;

END //

DELIMITA ;
