import pool from "../../../../lib/db";

export default async function handler(req, res) {
  const { user_id } = req.query;

  if (!user_id) {
    return res.status(400).json({ success: false, error: "User ID is required" });
  }

  try {
    console.log(`Fetching attendance history for user_id: ${user_id}`);

    // Get user details first
    const userRes = await pool.query(
      `SELECT student_id, name, email FROM users WHERE user_id = $1`,
      [user_id]
    );
    
    if (userRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: "User not found" });
    }

    const user = userRes.rows[0];
    console.log('User found:', user);

    // Get ALL attendance records for this user - NO DATE FILTERS
    const attendanceResult = await pool.query(
      `SELECT *,
              CASE 
                WHEN entry_time IS NOT NULL AND exit_time IS NULL THEN 'entry'
                WHEN entry_time IS NOT NULL AND exit_time IS NOT NULL THEN 'exit'
                ELSE NULL 
              END as type
       FROM attendance 
       WHERE user_id = $1
       ORDER BY date DESC`,
      [user_id]
    );

    console.log(`Found ${attendanceResult.rows.length} attendance records`);

    // If we have records, show them. If not, return empty array.
    if (attendanceResult.rows.length === 0) {
      console.log('No attendance records found for user');
      return res.status(200).json({
        success: true,
        data: []
      });
    }

    // Debug: Log the first record to see what we're getting
    console.log('First attendance record:', {
      id: attendanceResult.rows[0].id,
      user_id: attendanceResult.rows[0].user_id,
      date: attendanceResult.rows[0].date,
      entry_time: attendanceResult.rows[0].entry_time,
      exit_time: attendanceResult.rows[0].exit_time,
      status: attendanceResult.rows[0].status,
      work_mode: attendanceResult.rows[0].work_mode,
      is_late: attendanceResult.rows[0].is_late
    });

    // Enhanced time formatting function
    const formatTime = (timeString) => {
      if (!timeString) return null;
      
      try {
        // Handle PostgreSQL time with timezone format (e.g., "11:00:32+00")
        const timePart = timeString.split('+')[0].split('-')[0];
        const [hoursStr, minutesStr, secondsStr] = timePart.split(':');
        
        let hours = parseInt(hoursStr);
        const minutes = parseInt(minutesStr);
        
        if (isNaN(hours) || isNaN(minutes)) {
          return null;
        }

        const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12;
        hours = hours === 0 ? 12 : hours;
        
        return `${hours}:${minutes.toString().padStart(2, '0')} ${ampm}`;
      } catch (error) {
        console.error('Error formatting time:', error, 'Time string:', timeString);
        return null;
      }
    };

    // Determine status for display
    const getDisplayStatus = (record) => {
      if (!record) return 'absent';
      if (record.is_late) return 'late';
      if (record.status === 'present') return 'present';
      return 'absent';
    };

    // Format all attendance records
    const formattedData = attendanceResult.rows.map(record => {
      const formattedEntryTime = formatTime(record.entry_time);
      const formattedExitTime = formatTime(record.exit_time);
      const displayStatus = getDisplayStatus(record);

      return {
        id: record.id,
        user_id: record.user_id,
        student_id: record.student_id || user.student_id,
        name: record.name || user.name,
        email: record.email || user.email,
        date: record.date.toISOString().split('T')[0],
        entry_time: record.entry_time,
        exit_time: record.exit_time,
        work_mode: record.work_mode || 'office',
        status: record.status,
        display_status: displayStatus,
        note: record.note,
        is_late: record.is_late || false,
        is_early: record.is_early || false,
        created_at: record.created_at,
        updated_at: record.updated_at,
        formatted_entry_time: formattedEntryTime || '-',
        formatted_exit_time: formattedExitTime || '-',
        type: record.type,
        has_attendance: true
      };
    });

    console.log(`Successfully formatted ${formattedData.length} records`);
    console.log('Sample formatted record:', formattedData[0]);

    res.status(200).json({
      success: true,
      data: formattedData
    });
  } catch (err) {
    console.error("Error fetching attendance history:", err);
    res.status(500).json({ 
      success: false, 
      error: err.message,
      details: "Database query failed"
    });
  }
}