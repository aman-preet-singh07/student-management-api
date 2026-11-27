require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mysql = require('mysql2/promise');

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true
});

app.get('/health', async (req, res) => {
  try { await db.query('SELECT 1'); res.json({status:'ok', database:'connected'}); }
  catch (err) { res.status(503).json({status:'error', database:'unavailable'}); }
});

    app.get('/api/students', async (req,res) => {
  const [rows] = await db.query('SELECT * FROM students ORDER BY id DESC');
  res.json(rows);
});
app.post('/api/students', async (req,res) => {
  const {full_name,email,phone=null} = req.body;
  if (!full_name || !email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({error:'Valid full_name and email are required'});
  const [r] = await db.execute('INSERT INTO students(full_name,email,phone) VALUES(?,?,?)',[full_name,email,phone]);
  res.status(201).json({id:r.insertId, message:'Student created'});
});
app.get('/api/students/:id', async (req,res) => {
  const [rows] = await db.execute('SELECT * FROM students WHERE id=?',[req.params.id]);
  if (!rows.length) return res.status(404).json({error:'Student not found'});
  const [courses] = await db.execute('SELECT c.id,c.title,c.course_code FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.student_id=?',[req.params.id]);
  res.json({...rows[0],courses});
});
app.patch('/api/students/:id', async (req,res) => {
  const keys=['full_name','email','phone']; const fields=keys.filter(k=>req.body[k]!==undefined);
  if (!fields.length) return res.status(400).json({error:'No fields supplied'});
  const [r]=await db.execute(`UPDATE students SET ${fields.map(k=>`${k}=?`).join(',')} WHERE id=?`,[...fields.map(k=>req.body[k]),req.params.id]);
  if(!r.affectedRows) return res.status(404).json({error:'Student not found'});
  res.json({message:'Student updated'});
});
app.post('/api/courses', async (req,res) => {
  const {title,course_code}=req.body;
  if(!title || !course_code) return res.status(400).json({error:'title and course_code are required'});
  const [r]=await db.execute('INSERT INTO courses(title,course_code) VALUES(?,?)',[title,course_code]);
  res.status(201).json({id:r.insertId});
});
app.post('/api/enrolments', async (req,res) => {
  const {student_id,course_id}=req.body;
  if(!student_id || !course_id) return res.status(400).json({error:'student_id and course_id are required'});
  const [r]=await db.execute('INSERT INTO enrolments(student_id,course_id) VALUES(?,?)',[student_id,course_id]);
  res.status(201).json({id:r.insertId});
});
app.post('/api/attendance', async (req,res) => {
  const {student_id,course_id,attendance_date,status}=req.body;
  if(!student_id || !course_id || !attendance_date || !['present','absent','late'].includes(status)) return res.status(400).json({error:'Invalid attendance details'});
  await db.execute('INSERT INTO attendance(student_id,course_id,attendance_date,status) VALUES(?,?,?,?)',[student_id,course_id,attendance_date,status]);
  res.status(201).json({message:'Attendance recorded'});
});
app.get('/api/reports/attendance/:studentId', async (req,res) => {
  const [rows]=await db.execute(`SELECT status,COUNT(*) AS total FROM attendance WHERE student_id=? GROUP BY status`,[req.params.studentId]);
  res.json(rows);
});
app.delete('/api/students/:id', async (req,res) => {
  const [r]=await db.execute('DELETE FROM students WHERE id=?',[req.params.id]);
  if(!r.affectedRows) return res.status(404).json({error:'Student not found'});
  res.status(204).end();
});

app.use((req,res) => res.status(404).json({error:'Route not found'}));
app.use((err,req,res,next) => {
  console.error(err);
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({error:'A record with this unique value already exists'});
  if (err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({error:'Referenced record does not exist'});
  res.status(500).json({error:'Internal server error'});
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
