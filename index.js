import express from 'express';
import "dotenv/config";

const PORT = process.env.PORT

const app = express();

app.listen(PORT, () => {
    console.log("1.. 2.. 3.. Estamos no ar!!");
})