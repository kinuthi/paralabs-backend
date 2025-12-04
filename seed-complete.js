require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/models/User');
const Course = require('./src/models/Course');
const Enrollment = require('./src/models/Enrollment');
const Payment = require('./src/models/Payment');

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('MongoDB connected');
    } catch (error) {
        console.error('MongoDB connection error:', error);
        process.exit(1);
    }
};

const seedData = async () => {
    try {
        await connectDB();

        // Clear existing data (optional)
        console.log('Clearing existing data...');
        // await User.deleteMany({ role: { $ne: 'admin' } });
        // await Course.deleteMany({});
        // await Enrollment.deleteMany({});
        // await Payment.deleteMany({});

        // Create admin user if doesn't exist
        let admin = await User.findOne({ email: 'admin@cleaningschool.co.ke' });
        if (!admin) {
            admin = await User.create({
                name: 'Admin User',
                email: 'admin@cleaningschool.co.ke',
                phone: '+254700000001',
                password: 'admin123',
                role: 'admin',
                isVerified: true
            });
            console.log('Admin user created');
        }

        // Create tutor if doesn't exist
        let tutor = await User.findOne({ email: 'tutor@cleaningschool.co.ke' });
        if (!tutor) {
            tutor = await User.create({
                name: 'John Kamau',
                email: 'tutor@cleaningschool.co.ke',
                phone: '+254700000002',
                password: 'tutor123',
                role: 'tutor',
                isVerified: true
            });
            console.log('Tutor user created');
        }

        // Create students
        const studentEmails = [
            'student1@test.com',
            'student2@test.com',
            'student3@test.com',
            'mary@test.com',
            'peter@test.com'
        ];

        const students = [];
        for (let i = 0; i < studentEmails.length; i++) {
            let student = await User.findOne({ email: studentEmails[i] });
            if (!student) {
                student = await User.create({
                    name: `Student ${i + 1}`,
                    email: studentEmails[i],
                    phone: `+25470000001${i}`,
                    password: 'student123',
                    role: 'student',
                    isVerified: true
                });
                console.log(`Student ${i + 1} created`);
            }
            students.push(student);
        }

        // Check if courses exist
        let coursesCount = await Course.countDocuments();
        if (coursesCount === 0) {
            console.log('Creating courses...');
            
            const courses = await Course.create([
                {
                    title: 'Introduction to Professional Cleaning',
                    description: 'Learn the fundamentals of professional cleaning services',
                    category: 'Basic Cleaning',
                    level: 'beginner',
                    price: 2500,
                    duration: 180,
                    tutor: tutor._id,
                    status: 'published',
                    averageRating: 4.5,
                    totalRatings: 25,
                    totalEnrollments: 150,
                    learningOutcomes: [
                        'Master basic cleaning techniques',
                        'Understand cleaning equipment',
                        'Learn safety protocols',
                        'Get certified'
                    ],
                    prerequisites: ['Basic English or Swahili'],
                    modules: [
                        {
                            title: 'Module 1: Introduction',
                            description: 'Getting started with professional cleaning',
                            order: 1,
                            lessons: [
                                {
                                    title: 'Welcome to the Course',
                                    description: 'Course overview and objectives',
                                    order: 1,
                                    contentType: 'video',
                                    duration: 15
                                },
                                {
                                    title: 'Basic Principles',
                                    description: 'Understanding cleaning fundamentals',
                                    order: 2,
                                    contentType: 'text',
                                    duration: 20
                                }
                            ]
                        }
                    ]
                },
                {
                    title: 'Advanced Floor Care Techniques',
                    description: 'Master advanced techniques for all floor types',
                    category: 'Advanced Techniques',
                    level: 'advanced',
                    price: 5500,
                    duration: 300,
                    tutor: tutor._id,
                    status: 'published',
                    averageRating: 4.8,
                    totalRatings: 18,
                    totalEnrollments: 80,
                    learningOutcomes: [
                        'Advanced floor cleaning methods',
                        'Equipment mastery',
                        'Different floor types'
                    ],
                    prerequisites: ['Basic cleaning knowledge'],
                    modules: []
                },
                {
                    title: 'Commercial Kitchen Cleaning',
                    description: 'Specialized cleaning for commercial kitchens',
                    category: 'Specialized Services',
                    level: 'intermediate',
                    price: 4500,
                    duration: 240,
                    tutor: tutor._id,
                    status: 'published',
                    averageRating: 4.6,
                    totalRatings: 12,
                    totalEnrollments: 60,
                    learningOutcomes: [
                        'Kitchen hygiene standards',
                        'Food safety protocols',
                        'Equipment cleaning'
                    ],
                    prerequisites: [],
                    modules: []
                },
                {
                    title: 'Window Cleaning Mastery',
                    description: 'Professional window cleaning techniques',
                    category: 'Specialized Services',
                    level: 'intermediate',
                    price: 3500,
                    duration: 180,
                    tutor: tutor._id,
                    status: 'published',
                    averageRating: 4.7,
                    totalRatings: 20,
                    totalEnrollments: 95,
                    learningOutcomes: [],
                    prerequisites: [],
                    modules: []
                },
                {
                    title: 'Carpet and Upholstery Care',
                    description: 'Expert techniques for carpet and furniture cleaning',
                    category: 'Advanced Techniques',
                    level: 'intermediate',
                    price: 4000,
                    duration: 200,
                    tutor: tutor._id,
                    status: 'published',
                    averageRating: 4.5,
                    totalRatings: 15,
                    totalEnrollments: 70,
                    learningOutcomes: [],
                    prerequisites: [],
                    modules: []
                },
                {
                    title: 'Green Cleaning Solutions',
                    description: 'Eco-friendly cleaning methods and products',
                    category: 'Basic Cleaning',
                    level: 'beginner',
                    price: 3000,
                    duration: 150,
                    tutor: tutor._id,
                    status: 'published',
                    averageRating: 4.4,
                    totalRatings: 22,
                    totalEnrollments: 110,
                    learningOutcomes: [],
                    prerequisites: [],
                    modules: []
                }
            ]);

            console.log(`${courses.length} courses created`);

            // Create enrollments
            const enrollments = [];
            for (let i = 0; i < students.length; i++) {
                const student = students[i];
                const numEnrollments = Math.floor(Math.random() * 3) + 1; // 1-3 enrollments per student
                
                for (let j = 0; j < numEnrollments && j < courses.length; j++) {
                    const course = courses[j];
                    const progress = Math.floor(Math.random() * 100);
                    const status = progress === 100 ? 'completed' : 'active';
                    
                    const enrollment = await Enrollment.create({
                        student: student._id,
                        course: course._id,
                        status,
                        progress,
                        enrolledAt: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000) // Random date in last 30 days
                    });
                    
                    enrollments.push(enrollment);

                    // Create payment for enrollment
                    await Payment.create({
                        user: student._id,
                        course: course._id,
                        amount: course.price,
                        status: 'completed',
                        paymentMethod: 'mpesa',
                        transactionId: `MPESA${Date.now()}${i}${j}`,
                        createdAt: enrollment.enrolledAt
                    });
                }
            }

            console.log(`${enrollments.length} enrollments created`);
            console.log(`${enrollments.length} payments created`);
        } else {
            console.log(`${coursesCount} courses already exist`);
        }

        console.log('\n✅ Seed completed successfully!');
        console.log('\nTest Accounts:');
        console.log('Admin: admin@cleaningschool.co.ke / admin123');
        console.log('Tutor: tutor@cleaningschool.co.ke / tutor123');
        console.log('Student: student1@test.com / student123');
        
        process.exit(0);
    } catch (error) {
        console.error('Seed error:', error);
        process.exit(1);
    }
};

seedData();
