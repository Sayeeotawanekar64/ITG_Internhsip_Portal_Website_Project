import db from "./db.js";
import formidable from "formidable";
import fs from "fs";
import path from "path";

export const config = {
  api: {
    bodyParser: false,
  },
};

// Helper function to safely delete files
const safeDeleteFile = (filePath) => {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
    console.error(`Error deleting file ${filePath}:`, error);
  }
};

// Function to delete ALL old files for a user
const deleteAllUserProfilePhotos = (dir, userId, userName) => {
  try {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir);
      const sanitizedName = userName.replace(/[^a-zA-Z0-9]/g, "_");
      
      console.log(`Looking for profile photo files to delete for user in ${dir}`);
      console.log(`Files in directory:`, files);
      
      files.forEach(file => {
        const filePath = path.join(dir, file);
        const fileName = path.parse(file).name;
        
        // Check if file matches profile photo pattern
        if (fileName.includes(userId) || fileName.includes(sanitizedName)) {
          console.log(`Deleting old profile photo: ${filePath}`);
          safeDeleteFile(filePath);
        }
      });
    }
  } catch (error) {
    console.error(`Error deleting old files in ${dir}:`, error);
  }
};

// Function to delete old resume files
const deleteAllUserResumes = (dir, userId, userName) => {
  try {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir);
      const sanitizedName = userName.replace(/[^a-zA-Z0-9]/g, "_");
      
      console.log(`Looking for resume files to delete for user in ${dir}`);
      
      files.forEach(file => {
        const filePath = path.join(dir, file);
        const fileName = path.parse(file).name;
        
        // Check if file matches resume pattern
        if ((fileName.includes(userId) || fileName.includes(sanitizedName)) && path.extname(file).toLowerCase() === '.pdf') {
          console.log(`Deleting old resume: ${filePath}`);
          safeDeleteFile(filePath);
        }
      });
    }
  } catch (error) {
    console.error(`Error deleting old resume files in ${dir}:`, error);
  }
};

// Function to get file extension from mime type as fallback
const getExtensionFromMime = (mimeType, originalFilename) => {
  // First try to get extension from original filename
  const extFromName = path.extname(originalFilename);
  if (extFromName) return extFromName;
  
  // Fallback to mime type mapping
  const mimeToExt = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
  };
  
  return mimeToExt[mimeType] || '.jpg'; // Default to jpg
};

// Function to add delay
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    // Add 2-second delay
    await delay(5000);

    // Create directories if they don't exist - using the correct path structure
    const profilePhotoDir = path.join(process.cwd(), "public", "student_interns", "profile_photo");
    const resumeDir = path.join(process.cwd(), "public", "student_interns", "resume");
    const tmpDir = path.join(process.cwd(), "public", "tmp");
    
    [profilePhotoDir, resumeDir, tmpDir].forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log(`Created directory: ${dir}`);
      }
    });

    const form = formidable({
      uploadDir: tmpDir,
      keepExtensions: true,
      maxFileSize: 1 * 1024 * 1024, // 1MB limit for profile photos (reduced from 5MB)
      maxFieldsSize: 2 * 1024 * 1024, // 2MB for all fields (including resume)
      maxTotalFileSize: 1.5 * 1024 * 1024, // 1.5MB for all files combined
    });

    const [fields, files] = await form.parse(req);

    // Extract fields from form data
    const email = fields.email?.[0];
    
    if (!email) {
      return res.status(400).json({ error: "Missing email" });
    }

    // First get the current profile to preserve existing file paths if not updated
    const currentProfile = await db.query(
      `SELECT profile_photo, resume, name FROM student_profiles WHERE email = $1`,
      [email]
    );

    let profilePhotoPath = null;
    let resumePath = null;
    const userName = fields.name?.[0] || (currentProfile.rows[0]?.name || 'student');
    const sanitizedName = userName.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase();

    // Handle profile photo upload - only if a new file is provided
    if (files.profilePhoto && files.profilePhoto[0]) {
      const profilePhoto = files.profilePhoto[0];
      
      // Server-side validation for file size (1MB)
      if (profilePhoto.size > 1 * 1024 * 1024) {
        safeDeleteFile(profilePhoto.filepath);
        return res.status(413).json({ 
          error: "File too large", 
          details: "Profile photo must be 1MB or smaller" 
        });
      }
      
      // Validate file type
      if (!['image/jpeg', 'image/jpg', 'image/png'].includes(profilePhoto.mimetype)) {
        safeDeleteFile(profilePhoto.filepath);
        return res.status(400).json({ 
          error: "Invalid file type", 
          details: "Only JPG and PNG images are allowed" 
        });
      }

      // Get file extension with fallback
      let photoExt = path.extname(profilePhoto.originalFilename);
      if (!photoExt) {
        photoExt = getExtensionFromMime(profilePhoto.mimetype, profilePhoto.originalFilename);
      }
      
      // Use the naming pattern: name_profile_photo
      const photoFileName = `${sanitizedName}_profile_photo${photoExt}`;
      const newPath = path.join(profilePhotoDir, photoFileName);
      
      // DELETE ALL existing profile photos for this user BEFORE saving new one
      console.log(`Deleting all old profile photos for user ${email}`);
      deleteAllUserProfilePhotos(profilePhotoDir, email, userName);

      try {
        // Read the temporary file and write to destination
        const fileData = fs.readFileSync(profilePhoto.filepath);
        fs.writeFileSync(newPath, fileData);
        
        // Use the correct path structure
        profilePhotoPath = `/student_interns/profile_photo/${photoFileName}`;
        console.log(`Profile photo saved as: ${photoFileName} (${profilePhoto.size} bytes)`);
        console.log(`New profile path: ${profilePhotoPath}`);
      } catch (error) {
        console.error("Error processing profile photo:", error);
        safeDeleteFile(profilePhoto.filepath);
        return res.status(500).json({ error: "Error processing profile photo" });
      } finally {
        // Always delete the temporary file
        safeDeleteFile(profilePhoto.filepath);
      }
    } else if (currentProfile.rows.length > 0) {
      // Keep existing profile photo if no new file uploaded
      profilePhotoPath = currentProfile.rows[0].profile_photo;
      console.log(`No new photo uploaded, keeping existing: ${profilePhotoPath}`);
    }

    // Handle resume upload - only if a new file is provided
    if (files.resume && files.resume[0]) {
      const resume = files.resume[0];
      
      // Server-side validation for file size (1MB)
      if (resume.size > 1 * 1024 * 1024) {
        safeDeleteFile(resume.filepath);
        return res.status(413).json({ 
          error: "File too large", 
          details: "Resume must be 1MB or smaller" 
        });
      }
      
      // Validate file type
      if (resume.mimetype !== 'application/pdf') {
        safeDeleteFile(resume.filepath);
        return res.status(400).json({ 
          error: "Invalid file type", 
          details: "Only PDF files are allowed for resume" 
        });
      }

      // Use the naming pattern: name_resume
      const resumeFileName = `${sanitizedName}_resume.pdf`;
      const newPath = path.join(resumeDir, resumeFileName);
      
      // DELETE ALL existing resumes for this user BEFORE saving new one
      console.log(`Deleting all old resumes for user ${email}`);
      deleteAllUserResumes(resumeDir, email, userName);

      try {
        // Read the temporary file and write to destination
        const fileData = fs.readFileSync(resume.filepath);
        fs.writeFileSync(newPath, fileData);
        
        // Use the correct path structure
        resumePath = `/student_interns/resume/${resumeFileName}`;
        console.log(`Resume saved as: ${resumeFileName} (${resume.size} bytes)`);
        console.log(`New resume path: ${resumePath}`);
      } catch (error) {
        console.error("Error processing resume:", error);
        safeDeleteFile(resume.filepath);
        return res.status(500).json({ error: "Error processing resume" });
      } finally {
        // Always delete the temporary file
        safeDeleteFile(resume.filepath);
      }
    } else if (currentProfile.rows.length > 0) {
      // Keep existing resume if no new file uploaded
      resumePath = currentProfile.rows[0].resume;
      console.log(`No new resume uploaded, keeping existing: ${resumePath}`);
    }

    // Extract other fields with proper validation
    const name = fields.name?.[0] || null;
    const dateOfBirth = fields.dateOfBirth?.[0] || null;
    const gender = fields.gender?.[0] || null;
    const phone = fields.phone?.[0] || null;
    const address = fields.address?.[0] || null;
    const college = fields.college?.[0] || null;
    const branch = fields.branch?.[0] || null;
    const cgpa = fields.cgpa?.[0] ? parseFloat(fields.cgpa[0]) : null;
    const yearOfStudy = fields.yearOfStudy?.[0] || null;
    const about = fields.about?.[0] || null;
    const skills = fields.skills?.[0] || null;
    const linkedin = fields.linkedin?.[0] || null;
    const github = fields.github?.[0] || null;

    // Validate required fields
    if (!name || !dateOfBirth || !gender || !phone || !college || !branch || 
        cgpa === null || !yearOfStudy || !skills || !linkedin || !address) {
      return res.status(400).json({ 
        error: "Missing required fields", 
        details: "Please fill all required fields" 
      });
    }

    // Validate CGPA range
    if (cgpa < 0 || cgpa > 10) {
      return res.status(400).json({ 
        error: "Invalid CGPA", 
        details: "CGPA must be between 0 and 10" 
      });
    }

    // Fix for DOB issue - ensure proper date format and prevent automatic changes
    let formattedDateOfBirth = dateOfBirth;
    
    // If DOB is in a format that might be changing, parse and format it properly
    if (dateOfBirth) {
      try {
        // Parse the date and format it as YYYY-MM-DD to prevent timezone issues
        const date = new Date(dateOfBirth);
        if (!isNaN(date.getTime())) {
          // Format as YYYY-MM-DD to avoid timezone issues
          const year = date.getFullYear();
          const month = String(date.getMonth() + 1).padStart(2, '0');
          const day = String(date.getDate()).padStart(2, '0');
          formattedDateOfBirth = `${year}-${month}-${day}`;
          console.log(`Original DOB: ${dateOfBirth}, Formatted DOB: ${formattedDateOfBirth}`);
        }
      } catch (error) {
        console.error("Error formatting date of birth:", error);
        // Keep original if formatting fails
      }
    }

    // Check if profile already exists
    const existingProfile = await db.query(
      `SELECT * FROM student_profiles WHERE email = $1`,
      [email]
    );

    let result;
    
    if (existingProfile.rows.length > 0) {
      // Update existing profile - use the formatted DOB
      const query = `
        UPDATE student_profiles 
        SET name = $1, dob = $2, gender = $3, phone = $4, address = $5, 
            college = $6, branch = $7, cgpa = $8, year_of_study = $9, 
            about = $10, skills = $11, linkedin_url = $12, github_url = $13,
            profile_photo = $14, resume = $15, updated_at = NOW()
        WHERE email = $16
        RETURNING *
      `;

      const params = [
        name,
        formattedDateOfBirth, // Use the properly formatted DOB
        gender,
        phone,
        address,
        college,
        branch,
        cgpa,
        yearOfStudy,
        about,
        skills,
        linkedin,
        github,
        profilePhotoPath,
        resumePath,
        email
      ];

      console.log("Updating profile with params:", params);
      result = await db.query(query, params);
    } else {
      // Create new profile - use the formatted DOB
      const query = `
        INSERT INTO student_profiles 
        (name, email, dob, gender, phone, address, college, branch, cgpa, 
         year_of_study, about, skills, linkedin_url, github_url, profile_photo, resume)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING *
      `;

      const params = [
        name,
        email,
        formattedDateOfBirth, // Use the properly formatted DOB
        gender,
        phone,
        address,
        college,
        branch,
        cgpa,
        yearOfStudy,
        about,
        skills,
        linkedin,
        github,
        profilePhotoPath,
        resumePath
      ];

      console.log("Creating new profile with params:", params);
      result = await db.query(query, params);
    }

    if (result.rows.length === 0) {
      return res.status(500).json({ error: "Profile save failed" });
    }

    return res.status(200).json({ 
      success: true, 
      profile: result.rows[0],
      profilePhotoPath: profilePhotoPath,
      resumePath: resumePath
    });
  } catch (err) {
    console.error("Error saving student profile:", err);
    
    // Handle file size errors specifically
    if (err.code === 1009) {
      return res.status(413).json({ 
        error: "File too large", 
        details: "Please check file size limits: Profile photo (1MB), Resume (1MB)" 
      });
    }
    
    // Handle database constraint errors
    if (err.code === '23505') { // unique_violation
      return res.status(400).json({ 
        error: "Profile already exists", 
        details: "A profile with this email already exists" 
      });
    }
    
    if (err.code === '23514') { // check_violation
      return res.status(400).json({ 
        error: "Validation error", 
        details: "Please check your input values (CGPA, gender, year of study, etc.)" 
      });
    }
    
    return res.status(500).json({ 
      error: "Database error", 
      details: err.message,
      code: err.code 
    });
  }
}