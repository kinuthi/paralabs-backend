const { S3Client } = require('@aws-sdk/client-s3');
const multer = require('multer');
const multerS3 = require('multer-s3');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// Configure DigitalOcean Spaces with AWS SDK v3
const s3Client = new S3Client({
  endpoint: `https://${process.env.DO_SPACES_ENDPOINT}`,
  region: process.env.DO_SPACES_REGION,
  credentials: {
    accessKeyId: process.env.DO_SPACES_KEY,
    secretAccessKey: process.env.DO_SPACES_SECRET
  }
});

// File filter to accept images only (for cover images)
const imageFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error('Only image files (jpeg, jpg, png, gif, webp) are allowed!'));
  }
};

// File filter for course resources (accepts ALL types including images)
const resourceFilter = (req, file, cb) => {
  const allowedMimes = [
    // Images
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/bmp',
    'image/tiff',
    'image/svg+xml',
    // Documents
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/rtf',
    'text/rtf',
    // Spreadsheets
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    // Presentations
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    // Text files
    'text/plain',
    'text/markdown',
    'application/json',
    // Archives
    'application/zip',
    'application/x-zip-compressed',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
    'application/gzip',
    // Audio
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/webm',
    // Video
    'video/mp4',
    'video/mpeg',
    'video/quicktime',
    'video/x-msvideo',
    'video/webm',
    // Other
    'application/octet-stream', // Generic binary file
  ];

  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    // Log the rejected file type for debugging
    console.warn(`⚠️ Rejected file type: ${file.mimetype} (${file.originalname})`);
    cb(new Error(`File type "${file.mimetype}" is not supported. Supported types: Images (PNG, JPG, GIF, WebP, SVG), Documents (PDF, DOC, DOCX), Spreadsheets (XLS, XLSX, CSV), Presentations (PPT, PPTX), Text files (TXT, MD), Archives (ZIP, RAR, 7Z), Audio/Video files.`), false);
  }
};

// File filter for session recordings (video and audio only)
const recordingFilter = (req, file, cb) => {
  const allowedMimes = [
    // Video
    'video/mp4',
    'video/mpeg',
    'video/quicktime',
    'video/x-msvideo',
    'video/webm',
    'video/x-matroska',
    'video/x-flv',
    // Audio
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/webm',
    'audio/mp4',
    'audio/x-m4a',
    'audio/aac'
  ];

  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    console.warn(`⚠️ Rejected recording file type: ${file.mimetype} (${file.originalname})`);
    cb(new Error(`File type "${file.mimetype}" is not supported for recordings. Supported types: MP4, WebM, MOV, AVI, MKV, MP3, WAV, OGG, M4A`), false);
  }
};

// Multer upload configuration for DigitalOcean Spaces (Images only - for cover images)
const upload = multer({
  storage: multerS3({
    s3: s3Client,
    bucket: process.env.DO_SPACES_BUCKET,
    acl: 'public-read',
    contentType: multerS3.AUTO_CONTENT_TYPE,
    key: function (req, file, cb) {
      const folder = 'courses';
      const fileName = `${folder}/${uuidv4()}${path.extname(file.originalname)}`;
      cb(null, fileName);
    }
  }),
  fileFilter: imageFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit for images
  }
});

// Multer upload configuration for course resources (ALL file types)
const uploadResource = multer({
  storage: multerS3({
    s3: s3Client,
    bucket: process.env.DO_SPACES_BUCKET,
    acl: 'public-read',
    contentType: multerS3.AUTO_CONTENT_TYPE,
    key: function (req, file, cb) {
      const folder = 'resources';
      // Sanitize filename to prevent issues
      const sanitizedName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
      const fileName = `${folder}/${uuidv4()}-${sanitizedName}`;
      cb(null, fileName);
    }
  }),
  fileFilter: resourceFilter,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit for resources
  }
});

// Multer upload configuration for session recordings (video/audio files)
const uploadRecording = multer({
  storage: multerS3({
    s3: s3Client,
    bucket: process.env.DO_SPACES_BUCKET,
    acl: 'public-read',
    contentType: multerS3.AUTO_CONTENT_TYPE,
    key: function (req, file, cb) {
      const folder = 'recordings';
      const sanitizedName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
      const fileName = `${folder}/${uuidv4()}-${sanitizedName}`;
      cb(null, fileName);
    }
  }),
  fileFilter: recordingFilter,
  limits: {
    fileSize: 500 * 1024 * 1024 // 500MB limit for recordings
  }
});

// Helper function to delete file from Spaces
const deleteFromSpaces = async (fileUrl) => {
  try {
    if (!fileUrl) return;

    const { DeleteObjectCommand } = require('@aws-sdk/client-s3');

    // Extract key from URL - handle different URL formats
    let key;

    // Format 1: https://bucket.endpoint/key
    if (fileUrl.includes(`${process.env.DO_SPACES_BUCKET}.${process.env.DO_SPACES_ENDPOINT}/`)) {
      const urlParts = fileUrl.split(`${process.env.DO_SPACES_BUCKET}.${process.env.DO_SPACES_ENDPOINT}/`);
      if (urlParts.length < 2) return;
      key = urlParts[1];
    }
    // Format 2: https://endpoint/bucket/key
    else if (fileUrl.includes(`${process.env.DO_SPACES_ENDPOINT}/${process.env.DO_SPACES_BUCKET}/`)) {
      const urlParts = fileUrl.split(`${process.env.DO_SPACES_ENDPOINT}/${process.env.DO_SPACES_BUCKET}/`);
      if (urlParts.length < 2) return;
      key = urlParts[1];
    }
    // Format 3: Just the key
    else if (fileUrl.startsWith('courses/') || fileUrl.startsWith('resources/') || fileUrl.startsWith('recordings/')) {
      key = fileUrl;
    }
    else {
      console.warn('⚠️ Unable to parse file URL:', fileUrl);
      return;
    }

    const command = new DeleteObjectCommand({
      Bucket: process.env.DO_SPACES_BUCKET,
      Key: key
    });

    await s3Client.send(command);
    console.log('✅ File deleted from Spaces:', key);
  } catch (error) {
    console.error('❌ Error deleting file from Spaces:', error);
  }
};

// Helper function to get MIME type from extension (fallback)
const getMimeType = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  const mimeTypes = {
    // Images
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    // Documents
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    // Spreadsheets
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.csv': 'text/csv',
    // Presentations
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    // Text
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    // Archives
    '.zip': 'application/zip',
    '.rar': 'application/x-rar-compressed',
    '.7z': 'application/x-7z-compressed',
    // Audio
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/x-m4a',
    // Video
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.avi': 'video/x-msvideo',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
  };

  return mimeTypes[ext] || 'application/octet-stream';
};

module.exports = {
  upload,
  uploadResource,
  uploadRecording,
  deleteFromSpaces,
  getMimeType,
  s3Client
};