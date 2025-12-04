const mongoose = require('mongoose');
const Course = require('./src/models/Course');
const User = require('./src/models/User');
require('dotenv').config();

const sampleCourses = [
  {
    title: 'Introduction to Professional Cleaning',
    description: 'Learn the basics of professional cleaning including tools, techniques, and safety protocols.',
    category: 'Basic Cleaning',
    level: 'beginner',
    price: 2500,
    duration: 4,
    prerequisites: [],
    learningOutcomes: [
      'Understand cleaning safety protocols',
      'Master basic cleaning techniques',
      'Learn proper tool usage',
      'Identify different cleaning products'
    ],
    status: 'published',
    modules: [
      {
        title: 'Getting Started',
        description: 'Introduction to professional cleaning',
        order: 1,
        lessons: [
          {
            title: 'Welcome to the Course',
            description: 'Course overview and expectations',
            order: 1,
            contentType: 'video',
            duration: 15
          }
        ]
      }
    ]
  },
  {
    title: 'Advanced Floor Care Techniques',
    description: 'Master advanced floor cleaning and maintenance for various surfaces.',
    category: 'Advanced Techniques',
    level: 'advanced',
    price: 5500,
    duration: 8,
    prerequisites: ['Basic cleaning knowledge'],
    learningOutcomes: [
      'Advanced floor polishing',
      'Specialized equipment operation',
      'Floor restoration techniques'
    ],
    status: 'published'
  },
  {
    title: 'Commercial Kitchen Cleaning',
    description: 'Specialized training for commercial kitchen and food service cleaning.',
    category: 'Specialized Services',
    level: 'intermediate',
    price: 4500,
    duration: 6,
    prerequisites: ['Food safety basics'],
    learningOutcomes: [
      'Health code compliance',
      'Specialized equipment cleaning',
      'Sanitization protocols'
    ],
    status: 'published'
  },
  {
    title: 'Window Cleaning Mastery',
    description: 'Professional window cleaning for residential and commercial properties.',
    category: 'Specialized Services',
    level: 'intermediate',
    price: 3500,
    duration: 5,
    prerequisites: [],
    learningOutcomes: [
      'High-rise window cleaning',
      'Streak-free techniques',
      'Safety protocols'
    ],
    status: 'published'
  },
  {
    title: 'Green Cleaning Solutions',
    description: 'Eco-friendly cleaning methods and sustainable practices.',
    category: 'Basic Cleaning',
    level: 'beginner',
    price: 3000,
    duration: 4,
    prerequisites: [],
    learningOutcomes: [
      'Eco-friendly products',
      'Sustainable practices',
      'Natural cleaning solutions'
    ],
    status: 'published'
  },
  {
    title: 'Carpet and Upholstery Care',
    description: 'Professional carpet cleaning and upholstery maintenance.',
    category: 'Advanced Techniques',
    level: 'intermediate',
    price: 4000,
    duration: 6,
    prerequisites: ['Basic cleaning knowledge'],
    learningOutcomes: [
      'Stain removal techniques',
      'Steam cleaning',
      'Fabric identification'
    ],
    status: 'published'
  }
];

async function seedDatabase() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Find or create a tutor user
    let tutor = await User.findOne({ role: 'tutor' });
    
    if (!tutor) {
      tutor = await User.create({
        name: 'John Kamau',
        email: 'tutor@cleaningschool.co.ke',
        phone: '254712345678',
        password: 'password123',
        role: 'tutor',
        isVerified: true
      });
      console.log('Created sample tutor');
    }

    // Clear existing courses
    await Course.deleteMany({});
    console.log('Cleared existing courses');

    // Create courses with tutor
    const courses = sampleCourses.map(course => ({
      ...course,
      tutor: tutor._id,
      averageRating: Math.random() * 2 + 3, // 3-5 stars
      totalRatings: Math.floor(Math.random() * 100) + 10,
      totalEnrollments: Math.floor(Math.random() * 500) + 50
    }));

    await Course.insertMany(courses);
    console.log(`Created ${courses.length} sample courses`);

    console.log('✅ Database seeded successfully!');
    process.exit(0);
  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  }
}

seedDatabase();
