function cleanError(value) {
  return String(value || "erro desconhecido").replace(/`/g, "'").slice(0, 180);
}

function isAbortError(error) {
  const text = String(error?.message || error || "").toLowerCase();
  return text.includes("operation was aborted") || text.includes("aborted");
}

module.exports = {
  cleanError,
  isAbortError
};

