const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'pulseworks-api-tests-secret';

jest.mock('../src/models/User', () => ({
  findOne: jest.fn(),
  countDocuments: jest.fn(),
  create: jest.fn(),
  findById: jest.fn(),
}));
jest.mock('../src/models/Task', () => ({
  find: jest.fn(),
}));
jest.mock('../src/models/Notification', () => ({
  create: jest.fn(),
  deleteMany: jest.fn(),
}));
jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  error: jest.fn(),
}));

const User = require('../src/models/User');
const Task = require('../src/models/Task');
const { app } = require('../src/server');

const userId = '507f1f77bcf86cd799439011';
const admin = {
  _id: userId,
  name: 'Taylor Admin',
  email: 'taylor@example.com',
  role: 'Admin',
  active: true,
};

function authHeader(user = admin) {
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
  return `Bearer ${token}`;
}

function mockTaskList(tasks) {
  Task.find.mockReturnValue({
    populate: jest.fn().mockReturnValue({
      sort: jest.fn().mockResolvedValue(tasks),
    }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  User.findById.mockResolvedValue(admin);
});

describe('Register API', () => {
  test('registers a valid user and sets an HTTP-only auth cookie', async () => {
    User.findOne.mockResolvedValue(null);
    User.countDocuments.mockResolvedValue(0);
    User.create.mockImplementation(async (data) => ({ ...data, _id: userId }));

    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Taylor Admin', email: 'taylor@example.com', password: 'secure-pass-123' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ id: userId, email: 'taylor@example.com', role: 'Admin' });
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
    const savedUser = User.create.mock.calls[0][0];
    expect(savedUser.password).not.toBe('secure-pass-123');
    await expect(bcrypt.compare('secure-pass-123', savedUser.password)).resolves.toBe(true);
  });

  test('rejects invalid registration data', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'T', email: 'not-an-email', password: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid request data');
    expect(User.create).not.toHaveBeenCalled();
  });

  test('rejects an already registered email', async () => {
    User.findOne.mockResolvedValue(admin);

    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Taylor Admin', email: 'taylor@example.com', password: 'secure-pass-123' });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe('Email already registered');
  });
});

describe('Login API', () => {
  test('returns no user when checking a session without an auth cookie', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
  });

  test('logs in a valid user and sets an auth cookie', async () => {
    const user = { ...admin, password: await bcrypt.hash('secure-pass-123', 4) };
    User.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(user) });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'secure-pass-123' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: userId, email: user.email });
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
  });

  test('rejects invalid credentials and malformed login data', async () => {
    User.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    const invalidCredentials = await request(app)
      .post('/api/auth/login')
      .send({ email: 'taylor@example.com', password: 'wrong-password' });
    const malformedRequest = await request(app)
      .post('/api/auth/login')
      .send({ email: 'invalid-email', password: '' });

    expect(invalidCredentials.status).toBe(401);
    expect(invalidCredentials.body.message).toBe('Invalid email or password');
    expect(malformedRequest.status).toBe(400);
    expect(malformedRequest.body.message).toBe('Invalid request data');
  });
});

describe('Dashboard and Analytics API', () => {
  const tasks = [
    { _id: 'task-1', title: 'Review sprint', status: 'Pending' },
    { _id: 'task-2', title: 'Ship release', status: 'Completed' },
  ];

  test('returns task data for the Dashboard', async () => {
    mockTaskList(tasks);

    const response = await request(app)
      .get('/api/tasks')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body).toEqual(tasks);
  });

  test('returns statuses used by Analytics', async () => {
    mockTaskList(tasks);

    const response = await request(app)
      .get('/api/tasks')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body.map((task) => task.status)).toEqual(['Pending', 'Completed']);
  });

  test('rejects requests without authentication', async () => {
    const response = await request(app).get('/api/tasks');

    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Authentication required');
  });
});
