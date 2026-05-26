async function findAuditExecutor(guild, type, targetId) {
  const logs = await guild.fetchAuditLogs({ type, limit: 5 }).catch(() => null);
  const entry = logs?.entries?.find(item => {
    const target = item.target;
    return !targetId || target?.id === targetId;
  });
  return entry?.executor || null;
}

module.exports = {
  findAuditExecutor
};

