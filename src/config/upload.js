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

// File filter to accept only images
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

// Multer upload configuration for DigitalOcean Spaces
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
    fileSize: 5 * 1024 * 1024 // 5MB limit
  }
});

// Helper function to delete file from Spaces
const deleteFromSpaces = async (fileUrl) => {
  try {
    if (!fileUrl) return;
    
    const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
    
    // Extract key from URL
    const urlParts = fileUrl.split(`${process.env.DO_SPACES_BUCKET}.${process.env.DO_SPACES_ENDPOINT}/`);
    if (urlParts.length < 2) return;
    
    const key = urlParts[1];
    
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

module.exports = {
  upload,
  deleteFromSpaces,
  s3Client
};
