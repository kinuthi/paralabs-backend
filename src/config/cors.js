const corsOptions = {
  origin: [
    'http://localhost:53046',
    'http://localhost:3000',
    'http://127.0.0.1:53046',
    'https://online.cleaningschool.co.ke',
    'https://api.online.cleaningschool.co.ke'
  ],
  credentials: true,
  optionsSuccessStatus: 200
};

module.exports = corsOptions;
