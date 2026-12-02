const bcrypt = require('bcrypt');
const env = require('../../config/environment');
const ApiError = require('../../utils/ApiError');
const { Company, User, Role, AuditLog } = require('../../models');

async function getCompanyProfile(companyId) {
  const [company, roles] = await Promise.all([
    Company.findById(companyId).lean(),
    Role.find({ companyId, status: 'active' })
      .select('_id name description permissionCodes')
      .lean(),
  ]);

  if (!company) {
    throw new ApiError(404, 'Company not found');
  }

  return {
    company,
    roles,
  };
}

async function updateCompanyProfile(companyId, actorId, payload, context = {}) {
  const company = await Company.findById(companyId);
  if (!company) {
    throw new ApiError(404, 'Company not found');
  }

  if (payload.email && payload.email !== company.email) {
    const duplicate = await Company.findOne({
      email: payload.email,
      _id: { $ne: companyId },
    }).lean();
    if (duplicate) {
      throw new ApiError(409, 'Another company already uses this email');
    }
  }

  const allowedFields = [
    'name',
    'businessType',
    'email',
    'phone',
    'gstin',
    'currency',
    'timezone',
    'logoUrl',
  ];

  for (const field of allowedFields) {
    if (payload[field] !== undefined) {
      company[field] = payload[field];
    }
  }

  if (payload.address) {
    company.address = {
      ...company.address.toObject(),
      ...payload.address,
    };
  }

  if (payload.settings) {
    company.settings = {
      ...company.settings.toObject(),
      ...payload.settings,
    };
  }

  await company.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'company.update',
    resource: 'company',
    resourceId: company._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return company.toObject();
}

async function listCompanyUsers(companyId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { companyId };
  if (query.status) {
    filter.status = query.status;
  }
  if (query.search) {
    const escaped = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .populate('roleId', '_id name permissionCodes')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  const sanitizedUsers = users.map((u) => ({
    id: u._id.toString(),
    companyId: u.companyId.toString(),
    name: u.name,
    email: u.email,
    phone: u.phone,
    status: u.status,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    role: u.roleId
      ? {
          id: u.roleId._id.toString(),
          name: u.roleId.name,
        }
      : null,
  }));

  return {
    users: sanitizedUsers,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function resolveCompanyRole(companyId, { roleId, roleName }) {
  if (roleId) {
    const role = await Role.findOne({
      _id: roleId,
      companyId,
      status: 'active',
    }).lean();
    if (!role) {
      throw new ApiError(404, 'Role not found in this company');
    }
    return role;
  }

  const targetName = roleName || 'Employee';
  const role = await Role.findOne({
    name: targetName,
    companyId,
    status: 'active',
  }).lean();
  if (!role) {
    throw new ApiError(404, `Role '${targetName}' not found in this company`);
  }
  return role;
}

async function createCompanyUser(companyId, actorId, payload, context = {}) {
  const existingUser = await User.findOne({ email: payload.email }).lean();
  if (existingUser) {
    throw new ApiError(409, 'A user with this email already exists');
  }

  const role = await resolveCompanyRole(companyId, payload);
  const passwordHash = await bcrypt.hash(
    payload.password,
    env.BCRYPT_SALT_ROUNDS
  );

  // Strictly assign companyId from authenticated session
  const user = await User.create({
    companyId,
    roleId: role._id,
    name: payload.name,
    email: payload.email,
    phone: payload.phone || '',
    passwordHash,
    status: 'active',
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'company.user.create',
    resource: 'users',
    resourceId: user._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
    metadata: { assignedRole: role.name },
  });

  return {
    id: user._id.toString(),
    companyId: user.companyId.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    createdAt: user.createdAt,
    role: {
      id: role._id.toString(),
      name: role.name,
    },
  };
}

async function updateCompanyUser(
  companyId,
  actorId,
  targetUserId,
  payload,
  context = {}
) {
  // Tenant isolation: lookup strictly scoped by { _id, companyId }
  const user = await User.findOne({ _id: targetUserId, companyId });
  if (!user) {
    throw new ApiError(404, 'User not found in your company');
  }

  if (
    targetUserId === actorId &&
    payload.status &&
    payload.status !== 'active'
  ) {
    throw new ApiError(400, 'You cannot deactivate your own active account');
  }

  if (payload.name !== undefined) user.name = payload.name;
  if (payload.phone !== undefined) user.phone = payload.phone;
  if (payload.status !== undefined) user.status = payload.status;

  let resolvedRole;
  if (payload.roleId || payload.roleName) {
    resolvedRole = await resolveCompanyRole(companyId, payload);
    user.roleId = resolvedRole._id;
  } else {
    resolvedRole = await Role.findOne({ _id: user.roleId, companyId }).lean();
  }

  await user.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'company.user.update',
    resource: 'users',
    resourceId: user._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return {
    id: user._id.toString(),
    companyId: user.companyId.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    role: resolvedRole
      ? {
          id: resolvedRole._id.toString(),
          name: resolvedRole.name,
        }
      : null,
  };
}

module.exports = {
  getCompanyProfile,
  updateCompanyProfile,
  listCompanyUsers,
  createCompanyUser,
  updateCompanyUser,
};
