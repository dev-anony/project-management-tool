import mongoose from "mongoose";

export function describeMongoConnectionError(error) {
  const pending = [error];
  const seen = new Set();
  const hints = new Set();
  while (pending.length) {
    const detail = pending.pop();
    if (!detail || typeof detail !== 'object' || seen.has(detail)) continue;
    seen.add(detail);

    const { code, codeName, name, syscall } = detail;
    if (code === 18 || codeName === 'AuthenticationFailed' || (name === 'MongoServerError' && /bad auth|authentication failed/i.test(detail.message))) {
      hints.add('Authentication failed. Check the Atlas database username and password, and URL-encode special characters in the URI.');
    } else if (name === 'MongoParseError' || name === 'MongoInvalidArgumentError') {
      hints.add('Invalid MongoDB connection string. Copy a fresh driver URI and check its placeholders and options.');
    } else if (['ENOTFOUND', 'ENODATA', 'EAI_AGAIN', 'ESERVFAIL'].includes(code) || /^query(?:Srv|Txt)$/.test(syscall)) {
      hints.add('DNS lookup failed. Check the cluster hostname and that the cluster is active.');
    } else if (typeof code === 'string' && /^(ERR_SSL_|ERR_TLS_|CERT_|UNABLE_TO_VERIFY_LEAF_SIGNATURE$|SELF_SIGNED_CERT_IN_CHAIN$|DEPTH_ZERO_SELF_SIGNED_CERT$)/.test(code)) {
      hints.add('The TLS handshake failed. Check the Atlas IP Access List and TLS configuration.');
    }

    pending.push(detail.cause, detail.reason);
    if (detail.servers instanceof Map) {
      for (const server of detail.servers.values()) pending.push(server.error);
    }
  }

  // Emit only fixed descriptions; driver errors can contain connection details.
  return [...hints].join(' ') || 'Could not reach a MongoDB server. Check that the cluster is active and that your hosting service can reach it. For Atlas, check the IP Access List.';
}

const connectDB = async (mongoUri) => {
  try {
    const conn = await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`Error connecting to MongoDB. ${describeMongoConnectionError(error)}`);
    process.exit(1);
  }
};

export default connectDB;
