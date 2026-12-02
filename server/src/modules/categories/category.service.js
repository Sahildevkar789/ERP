const ApiError = require('../../utils/ApiError');
const { Category, Product, AuditLog } = require('../../models');

function toSlug(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function listCategories(companyId, query = {}) {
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
      { description: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [categories, total] = await Promise.all([
    Category.find(filter)
      .populate('parentCategoryId', '_id name slug')
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Category.countDocuments(filter),
  ]);

  return {
    categories: categories.map((c) => ({
      id: c._id.toString(),
      companyId: c.companyId.toString(),
      name: c.name,
      slug: c.slug,
      description: c.description,
      status: c.status,
      parentCategory: c.parentCategoryId
        ? {
            id: c.parentCategoryId._id.toString(),
            name: c.parentCategoryId.name,
            slug: c.parentCategoryId.slug,
          }
        : null,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function createCategory(companyId, actorId, payload, context = {}) {
  const slug = toSlug(payload.slug || payload.name);
  if (!slug) {
    throw new ApiError(400, 'Category slug cannot be empty');
  }

  if (payload.parentCategoryId) {
    const parent = await Category.findOne({
      _id: payload.parentCategoryId,
      companyId,
    }).lean();
    if (!parent) {
      throw new ApiError(404, 'Parent category not found in your company');
    }
  }

  const duplicate = await Category.findOne({
    companyId,
    $or: [{ name: payload.name }, { slug }],
  }).lean();
  if (duplicate) {
    throw new ApiError(409, 'Category with this name or slug already exists');
  }

  const category = await Category.create({
    companyId,
    name: payload.name,
    slug,
    description: payload.description || '',
    parentCategoryId: payload.parentCategoryId || null,
    status: payload.status || 'active',
  });

  await AuditLog.create({
    companyId,
    actorId,
    action: 'category.create',
    resource: 'categories',
    resourceId: category._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return {
    id: category._id.toString(),
    companyId: category.companyId.toString(),
    name: category.name,
    slug: category.slug,
    description: category.description,
    status: category.status,
    parentCategoryId: category.parentCategoryId
      ? category.parentCategoryId.toString()
      : null,
    createdAt: category.createdAt,
  };
}

async function updateCategory(companyId, actorId, categoryId, payload, context = {}) {
  const category = await Category.findOne({ _id: categoryId, companyId });
  if (!category) {
    throw new ApiError(404, 'Category not found');
  }

  if (payload.parentCategoryId !== undefined) {
    if (payload.parentCategoryId === categoryId) {
      throw new ApiError(400, 'A category cannot be its own parent');
    }
    if (payload.parentCategoryId) {
      const parent = await Category.findOne({
        _id: payload.parentCategoryId,
        companyId,
      }).lean();
      if (!parent) {
        throw new ApiError(404, 'Parent category not found in your company');
      }
    }
    category.parentCategoryId = payload.parentCategoryId || null;
  }

  if (payload.name !== undefined) {
    category.name = payload.name;
  }
  if (payload.slug !== undefined || payload.name !== undefined) {
    category.slug = toSlug(payload.slug || category.name);
  }
  if (payload.description !== undefined) {
    category.description = payload.description;
  }
  if (payload.status !== undefined) {
    category.status = payload.status;
  }

  await category.save();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'category.update',
    resource: 'categories',
    resourceId: category._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });

  return {
    id: category._id.toString(),
    companyId: category.companyId.toString(),
    name: category.name,
    slug: category.slug,
    description: category.description,
    status: category.status,
    parentCategoryId: category.parentCategoryId
      ? category.parentCategoryId.toString()
      : null,
    createdAt: category.createdAt,
  };
}

async function deleteCategory(companyId, actorId, categoryId, context = {}) {
  const category = await Category.findOne({ _id: categoryId, companyId });
  if (!category) {
    throw new ApiError(404, 'Category not found');
  }

  const [linkedProducts, childCategories] = await Promise.all([
    Product.countDocuments({ companyId, categoryId }),
    Category.countDocuments({ companyId, parentCategoryId: categoryId }),
  ]);

  if (linkedProducts > 0 || childCategories > 0) {
    throw new ApiError(
      409,
      'Cannot delete category with linked products or subcategories. Deactivate it instead.'
    );
  }

  await category.deleteOne();

  await AuditLog.create({
    companyId,
    actorId,
    action: 'category.delete',
    resource: 'categories',
    resourceId: category._id,
    status: 'success',
    ipAddress: context.ipAddress || '',
    userAgent: context.userAgent || '',
  });
}

module.exports = {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};
