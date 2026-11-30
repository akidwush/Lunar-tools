import {createServer} from 'node:http';
import {handleRequest} from './handler.ts';
createServer(handleRequest).listen(Number(process.env.PORT||3000),'0.0.0.0');
