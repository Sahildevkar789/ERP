const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../../config/environment');
const ApiError = require('../../utils/ApiError');
const { generateRandomToken, hashToken } = require('../../utils/crypto');
const mailer = require('../../utils/mailer');
const { runInTransaction, sessionOptions } = require('../../utils/transaction');
const {
  ACTIONS,
  RESOURCES,
  ROLES,
  ROLE_NAMES,
  DEFAULT_ROLE_PERMISSIONS,
} = require('../../constants/rbac');
const {
  Company,
  Permission,
  Role,
  User,
  RefreshToken,
  AuditLog,
} = require('../../models');

function slugifyCompanyName(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'company'}-${generateRandomToken(3)}`;
}

function parseDurationToMs(durationStr, fallbackMs) {
  const match = /^(\d+)([smhd])$/.exec(String(durationStr || '').trim());
  if (!match) return fallbackMs;
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

function signAccessToken(user, role) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      companyId: user.companyId.toString(),
      role: role.name,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

async function ensurePermissionCatalog(session) {
  const existingCount = await Permission.countDocuments(
    {},
    sessionOptions(session)
  );
  const expectedCount = RESOURCES.length * ACTIONS.length;
  if (existingCount >= expectedCount) {
    return Permission.find({}, null, sessionOptions(session)).lean();
  }

  const ops = [];
  for (const resource of RESOURCES) {
    for (const action of ACTIONS) {
      const code = `${resource}:${action}`;
      ops.push({
        updateOne: {
          filter: { code },
          update: {
            $setOnInsert: {
              code,
              resource,
              action,
              description: `Allow ${action} on ${resource}`,
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (ops.length > 0) {
    await Permission.bulkWrite(ops, sessionOptions(session));
  }

  return Permission.find({}, null, sessionOptions(session)).lean();
}

async function seedCompanyRoles(companyId, session) {
  const allPermissions = await ensurePermissionCatalog(session);
  const permIdByCode = new Map(allPermissions.map((p) => [p.code, p._id]));

  const roleDocs = ROLE_NAMES.map((roleName) => {
    const codes = DEFAULT_ROLE_PERMISSIONS[roleName] || [];
    const permissionIds = codes
      .map((code) => permIdByCode.get(code))
      .filter(Boolean);

    return {
      companyId,
      name: roleName,
      description: `Default ${roleName} role`,
      permissionCodes: codes,
      permissions: permissionIds,
      isSystem: true,
      status: 'active',
    };
  });

  const createdRoles = await Role.insertMany(roleDocs, sessionOptions(session));
  return createdRoles;
}

async function createRefreshTokenRecord({
  user,
  familyId,
  ipAddress = '',
  userAgent = '',
  session = null,
}) {
  const rawToken = generateRandomToken(40);
  const tokenHash = hashToken(rawToken);
  const ttlMs = parseDurationToMs(
    env.JWT_REFRESH_EXPIRES_IN,
    7 * 24 * 60 * 60 * 1000
  );

  await RefreshToken.create(
    [
      {
        companyId: user.companyId,
        userId: user._id,
        tokenHash,
        familyId: familyId || generateRandomToken(16),
        expiresAt: new Date(Date.now() + ttlMs),
        createdByIp: ipAddress,
        userAgent,
      },
    ],
    sessionOptions(session)
  );

  return { rawToken, tokenHash };
}

function sanitizeUserResponse(user, role, company) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    companyId: user.companyId.toString(),
    role: {
      id: role._id.toString(),
      name: role.name,
      permissions: role.permissionCodes || [],
    },
    company: company
      ? {
          id: company._id.toString(),
          name: company.name,
          businessType: company.businessType,
          email: company.email,
          currency: company.currency,
          timezone: company.timezone,
          status: company.status,
        }
      : undefined,
  };
}

async function registerCompanyAndAdmin(payload, context = {}) {
  const existingUser = await User.findOne({ email: payload.email }).lean();
  if (existingUser) {
    throw new ApiError(409, 'A user with this email already exists');
  }

  const existingCompany = await Company.findOne({
    email: payload.companyEmail,
  }).lean();
  if (existingCompany) {
    throw new ApiError(409, 'A company with this email already exists');
  }

  const passwordHash = await bcrypt.hash(
    payload.password,
    env.BCRYPT_SALT_ROUNDS
  );

  return runInTransaction(async (session) => {
    const [company] = await Company.create(
      [
        {
          name: payload.companyName,
          slug: slugifyCompanyName(payload.companyName),
          businessType: payload.businessType,
          email: payload.companyEmail,
          phone: payload.companyPhone,
          gstin: payload.gstin || '',
          currency: payload.currency,
          timezone: payload.timezone,
          address: payload.address,
          status: 'active',
        },
      ],
      sessionOptions(session)
    );

    const roles = await seedCompanyRoles(company._id, session);
    const adminRole = roles.find((r) => r.name === ROLES.COMPANY_ADMIN);

    const [user] = await User.create(
      [
        {
          companyId: company._id,
          roleId: adminRole._id,
          name: payload.adminName,
          email: payload.email,
          phone: payload.phone || '',
          passwordHash,
          status: 'active',
          lastLoginAt: new Date(),
        },
      ],
      sessionOptions(session)
    );

    const accessToken = signAccessToken(user, adminRole);
    const { rawToken: refreshToken } = await createRefreshTokenRecord({
      user,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      session,
    });

    await AuditLog.create(
      [
        {
          companyId: company._id,
          actorId: user._id,
          action: 'auth.register',
          resource: 'company',
          resourceId: company._id,
          status: 'success',
          ipAddress: context.ipAddress || '',
          userAgent: context.userAgent || '',
        },
      ],
      sessionOptions(session)
    );

    return {
      user: sanitizeUserResponse(user, adminRole, company),
      accessToken,
      refreshToken,
    };
  });
}

async function loginUser({ email, password }, context = {}) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (user.status !== 'active') {
    throw new ApiError(403, 'User account is inactive or locked');
  }

  const [company, role] = await Promise.all([
    Company.findById(user.companyId),
    Role.findOne({ _id: user.roleId, companyId: user.companyId }),
  ]);

  if (!company || company.status !== 'active') {
    throw new ApiError(403, 'Company account is inactive or suspended');
  }

  if (!role || role.status !== 'active') {
    throw new ApiError(403, 'Assigned role is inactive');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = signAccessToken(user, role);
  const { rawToken: refreshToken } = await createRefreshTokenRecord({
    user,
    ipAddress: context.ipAddress,
    userAgent: context.userAgent,
  });

  await AuditLog.create({
    companyId: company._id,
    actorId: user._id,
    action: 'auth.login',
    resource: 'auth',
    resourceId: user._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return {
    user: sanitizeUserResponse(user, role, company),
    accessToken,
    refreshToken,
  };
}

async function refreshSession(rawRefreshToken, context = {}) {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Refresh token is required');
  }

  const incomingHash = hashToken(rawRefreshToken);
  const existingToken = await RefreshToken.findOne({ tokenHash: incomingHash });

  if (!existingToken) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  if (existingToken.revokedAt) {
    // Reuse of an already-rotated token indicates theft: revoke whole family
    await RefreshToken.updateMany(
      { familyId: existingToken.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new ApiError(401, 'Refresh token has been revoked');
  }

  if (existingToken.expiresAt <= new Date()) {
    existingToken.revokedAt = new Date();
    await existingToken.save();
    throw new ApiError(401, 'Refresh token has expired');
  }

  const user = await User.findById(existingToken.userId);
  if (!user || user.status !== 'active') {
    throw new ApiError(401, 'User account is inactive or unavailable');
  }

  const [company, role] = await Promise.all([
    Company.findById(user.companyId),
    Role.findOne({ _id: user.roleId, companyId: user.companyId }),
  ]);

  if (!company || company.status !== 'active' || !role || role.status !== 'active') {
    throw new ApiError(403, 'Company or role is inactive');
  }

  const newRawRefreshToken = generateRandomToken(40);
  const newTokenHash = hashToken(newRawRefreshToken);
  const ttlMs = parseDurationToMs(
    env.JWT_REFRESH_EXPIRES_IN,
    7 * 24 * 60 * 60 * 1000
  );

  await runInTransaction(async (session) => {
    await RefreshToken.updateOne(
      { _id: existingToken._id },
      {
        $set: {
          revokedAt: new Date(),
          replacedByTokenHash: newTokenHash,
        },
      },
      sessionOptions(session)
    );

    await RefreshToken.create(
      [
        {
          companyId: user.companyId,
          userId: user._id,
          tokenHash: newTokenHash,
          familyId: existingToken.familyId,
          expiresAt: new Date(Date.now() + ttlMs),
          createdByIp: context.ipAddress || '',
          userAgent: context.userAgent || '',
        },
      ],
      sessionOptions(session)
    );
  });

  const accessToken = signAccessToken(user, role);

  return {
    user: sanitizeUserResponse(user, role, company),
    accessToken,
    refreshToken: newRawRefreshToken,
  };
}

async function logoutSession(rawRefreshToken, context = {}) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  const tokenDoc = await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { new: true }
  );

  if (tokenDoc) {
    await AuditLog.create({
      companyId: tokenDoc.companyId,
      actorId: tokenDoc.userId,
      action: 'auth.logout',
      resource: 'auth',
      resourceId: tokenDoc.userId,
      status: 'success',
      ipAddress: context.ipAddress || '',
      userAgent: context.userAgent || '',
    });
  }
}

async function getCurrentProfile(userId, companyId) {
  const user = await User.findOne({ _id: userId, companyId }).lean();
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const [company, role] = await Promise.all([
    Company.findById(companyId).lean(),
    Role.findOne({ _id: user.roleId, companyId }).lean(),
  ]);

  if (!company || !role) {
    throw new ApiError(404, 'Company or role not found');
  }

  return sanitizeUserResponse(user, role, company);
}

async function changePassword(
  userId,
  companyId,
  { currentPassword, newPassword },
  context = {}
) {
  const user = await User.findOne({ _id: userId, companyId }).select(
    '+passwordHash'
  );
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw new ApiError(400, 'Current password is incorrect');
  }

  user.passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);
  user.passwordChangedAt = new Date();
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, companyId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await AuditLog.create({
    companyId,
    actorId: user._id,
    action: 'auth.change_password',
    resource: 'user',
    resourceId: user._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });
}

async function forgotPassword(email, context = {}) {
  const user = await User.findOne({ email, status: 'active' });
  if (!user) {
    return {
      accepted: true,
    };
  }

  const resetToken = generateRandomToken(32);
  user.passwordResetTokenHash = hashToken(resetToken);
  user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();

  try {
    await mailer.sendPasswordResetEmail({
      toEmail: user.email,
      userName: user.name,
      resetToken,
      expiresMinutes: 15,
    });
  } catch (_err) {
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await user.save();
    throw new ApiError(
      503,
      'Unable to deliver password reset email at this time'
    );
  }

  await AuditLog.create({
    companyId: user.companyId,
    actorId: user._id,
    action: 'auth.forgot_password',
    resource: 'user',
    resourceId: user._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  // Never expose resetToken in API responses
  return {
    accepted: true,
  };
}

async function resetPassword({ token, newPassword }, context = {}) {
  const tokenHash = hashToken(token);
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpiresAt');

  if (!user) {
    throw new ApiError(400, 'Password reset token is invalid or has expired');
  }

  user.passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);
  user.passwordChangedAt = new Date();
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  await AuditLog.create({
    companyId: user.companyId,
    actorId: user._id,
    action: 'auth.reset_password',
    resource: 'user',
    resourceId: user._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });
}

module.exports = {
  registerCompanyAndAdmin,
  loginUser,
  refreshSession,
  logoutSession,
  getCurrentProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  seedCompanyRoles,
  parseDurationToMs,
};
