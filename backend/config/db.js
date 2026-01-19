const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    // Fix: MONGO_URI should be accessed from process.env
    const conn = await mongoose.connect(process.env.MONGO_URI);   
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;