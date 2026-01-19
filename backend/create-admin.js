const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config();

// Import User model with correct path
const User = require('./models/user');

async function createAdminUser() {
  try {
    // Connect to MongoDB
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Check if admin already exists
    const existingUser = await User.findOne({ email: 'myadminemail@gmail.com' });
    
    if (existingUser) {
      console.log('Admin user already exists, updating privileges...');
      
      // Use findByIdAndUpdate instead of manual update
      await User.findByIdAndUpdate(
        existingUser._id,
        { 
          isAdmin: true,
          isVerified: true,
          // Only set name if it's missing
          name: existingUser.name || 'Admin User'
        },
        { runValidators: false }
      );
      
      console.log('Admin privileges updated successfully');
    } else {
      // Create a new admin user
      // Hash the password
      const hashedPassword = await bcrypt.hash('securepassword123', 10);
      
      // Create the admin user
      const adminUser = new User({
        name: 'Admin User',
        email: 'myadminemail@gmail.com',
        password: hashedPassword,
        isAdmin: true,
        isVerified: true // Skip verification
      });
      
      await adminUser.save();
      console.log('Admin user created successfully');
    }
    
    console.log('Admin setup complete!');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Error creating admin user:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

createAdminUser();