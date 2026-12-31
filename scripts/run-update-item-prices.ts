import mongoose from 'mongoose';
import { handler } from '../netlify/functions/update-item-prices';

const HTTP_OK = 200;

const response = await handler({} as never, {} as never);
console.log('Local run complete:', response);

// The handler reports a failure in its response rather than throwing, so whatever ran this script has to be told.
if (response && response.statusCode !== HTTP_OK) process.exitCode = 1;

// The handler leaves the Mongo connection open for the next warm invocation; a script has to close it to exit.
await mongoose.disconnect();
