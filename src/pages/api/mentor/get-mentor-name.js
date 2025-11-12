// pages/api/mentor/get-mentor-name.js
import pool from '../../../../lib/db';

export default async function handler(req, res) {
  const { userId } = req.query;

  if (!userId) {
    return res.status(400).json({ error: 'User ID is required' });
  }

  try {
    const result = await pool.query(
      'SELECT name FROM mentor_profiles WHERE user_id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mentor not found' });
    }

    res.status(200).json({ mentorName: result.rows[0].name });
  } catch (error) {
    console.error('Error fetching mentor name:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}