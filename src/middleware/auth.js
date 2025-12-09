const jwt = require('jsonwebtoken');

const auth = (req, res, next) => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token, authorization denied' });
    }

    const token = authHeader.split(' ')[1];

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Set user info in request - support both formats
    req.user = {
      userId: decoded.id || decoded.userId,  // Legacy format
      id: decoded.id || decoded.userId,      // New format (for live sessions)
      email: decoded.email,
      role: decoded.role,
    };

    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(401).json({ message: 'Token is not valid' });
  }
};

// Protect middleware (alias for compatibility with live sessions)
const protect = auth;

// Authorize middleware - checks if user has required role
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Not authenticated' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `User role '${req.user.role}' is not authorized to access this route. Required: ${roles.join(', ')}`
      });
    }

    next();
  };
};

module.exports = auth;
module.exports.auth = auth;
module.exports.protect = protect;
module.exports.authorize = authorize;