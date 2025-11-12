import pool from '../../../../lib/db';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    const { studentId, days = 90 } = req.query;

    if (!studentId) {
      return res.status(400).json({ message: 'Student ID is required' });
    }

    // First get student's internship dates
    const studentResult = await pool.query(`
      SELECT 
        a.start_date,
        a.end_date
      FROM applications a
      WHERE a.user_id = $1
    `, [studentId]);

    const studentData = studentResult.rows[0];
    let query = `
      SELECT 
        a.*,
        u.student_id,
        u.name
      FROM attendance a
      INNER JOIN users u ON a.user_id = u.user_id
      WHERE a.user_id = $1 
    `;
    let params = [studentId];

    // If student has internship dates, only show attendance within that period
    if (studentData && studentData.start_date && studentData.end_date) {
      query += ` AND a.date BETWEEN $2 AND $3 `;
      params.push(studentData.start_date, studentData.end_date);
    }

    query += ` ORDER BY a.date DESC LIMIT $${params.length + 1}`;
    params.push(parseInt(days));

    const result = await pool.query(query, params);

    res.status(200).json({ 
      success: true, 
      attendance: result.rows 
    });
  } catch (error) {
    console.error('Error fetching student attendance history:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
}