import express from 'express';
import "dotenv/config";
import courseController from "./Controller/CourseController.js";

const PORT = process.env.PORT
const PATH = "/api/v1";

const app = express();

app.use(express.json());
app.use(PATH + "/course", courseController)



app.listen(PORT || 3000, () => {
    console.log("1.. 2.. 3.. Estamos no ar!!");
})