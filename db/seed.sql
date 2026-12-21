-- Seed data (demo only). Safe to run many times: INSERT OR IGNORE.

INSERT OR IGNORE INTO users (id, username, password_hash) VALUES
  (1, 'warda', 'pbkdf2:sha256:600000$s4ltwarda$b61f7d8e9ae7da34d57e2daf89258579a3598c14be05ab742ebc410da000d161'),
  (2, 'iman', 'pbkdf2:sha256:600000$s4ltiman$d750a11913448d9f583e73fcee04d5fa9f7f49f0270d120a87ed867618ddfa9e'),
  (3, 'faisal', 'pbkdf2:sha256:600000$s4ltfaisal$d835edd517c543ed64718a168d9ff260c0fc60b15a16cbc7425cf4c0872162d5'),
  (4, 'kashmala', 'pbkdf2:sha256:600000$s4ltkashmala$cb9c13e2fe7c6205dedf2f124c66b97ec473f54650ea1fc2d80efe9c586dade');

INSERT OR IGNORE INTO rooms (id, name) VALUES
  (1, 'lobby'),
  (2, 'os-lab');

INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES
  (1, 1), (1, 2), (1, 3), (1, 4),
  (2, 1), (2, 3), (2, 4);

INSERT OR IGNORE INTO messages (id, room_id, sender_id, body) VALUES
  (1, 1, 1, 'Welcome to ChatCore'),
  (2, 1, 2, 'Server core is running'),
  (3, 2, 3, 'Thread pool is ready'),
  (4, 2, 1, 'Rooms and locks are done');
