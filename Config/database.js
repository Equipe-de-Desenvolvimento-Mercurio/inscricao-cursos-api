import { Pool } from "pg";
import "dotenv/config";


const pool = new Pool({
    connectionString: process.env.CONNECTION_STRING,
})

export default pool;