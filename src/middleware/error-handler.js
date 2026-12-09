export function errorHandler(error, _req, res, _next) {
  const status = Number.isInteger(error.status) ? error.status : 500;
  const body = {
    error: status >= 500 && error.expose !== true ? 'Internal server error' : error.message
  };
  if (typeof error.code === 'string') body.code = error.code;
  res.status(status).json(body);
}
