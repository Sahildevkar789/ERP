const ApiResponse = require('../../utils/ApiResponse');
const asyncHandler = require('../../utils/asyncHandler');
const notificationService = require('./notification.service');

const list = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications(
    req.user.companyId,
    req.user.userId,
    req.query
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Notifications fetched successfully'));
});

const markRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markAsRead(
    req.user.companyId,
    req.user.userId,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, { notification }, 'Notification marked as read'));
});

const markAllRead = asyncHandler(async (req, res) => {
  await notificationService.markAllAsRead(req.user.companyId, req.user.userId);
  res
    .status(200)
    .json(new ApiResponse(200, null, 'All notifications marked as read'));
});

module.exports = {
  list,
  markRead,
  markAllRead,
};
