function selectConsoleStartupProfile(users, lastUserId) {
  if (!Array.isArray(users) || users.length === 0) return null;
  return users.find((user) => user && user.id === lastUserId) || users[0] || null;
}

module.exports = { selectConsoleStartupProfile };
