// pages/api/mentor/mentor-profile.js
import pool from "../../../../lib/db";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ message: "Method not allowed" });
  }

  const { mentorId } = req.query;

  if (!mentorId) {
    return res.status(400).json({ message: "Mentor ID is required" });
  }

  try {
    console.log("Querying for mentor profile:", mentorId);
    
    const query = `
      SELECT 
        mp.user_id,
        mp.name,
        mp.email,
        mp.contact_no as phone,
        mp.designation,
        mp.area_of_expertise,
        mp.years_of_experience,
        mp.bio,
        mp.profile_photo,
        mp.created_at
      FROM mentor_profiles mp
      WHERE mp.user_id = $1
    `;

    const result = await pool.query(query, [mentorId]);
    
    console.log("Mentor profile query result:", result.rows.length, "mentor found");
    
    if (result.rows.length === 0) {
      return res.status(404).json({ 
        success: false,
        message: "Mentor profile not found"
      });
    }

    const mentor = result.rows[0];
    
    res.status(200).json({ 
      success: true,
      mentor: mentor
    });
  } catch (error) {
    console.error("Error fetching mentor profile:", error);
    res.status(500).json({ 
      message: "Internal server error",
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
}