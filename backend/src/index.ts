import 'dotenv/config';
import express, {Request, Response, NextFunction} from 'express';  
import cors from 'cors';
import {db} from './prisma/db.js';
import categoryRoutes from './routes/categoryRoutes.js';
import productRoutes from './routes/productRoutes.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);

app.get ('/api/health', async (req: Request, res: Response) => {
    try{
       const categories = await db.orm.public.Category.all();
       res.json({
        status: 'ok',
        message: 'API is running',
        categoriesCount: categories.length,
       })
    }catch(error){
        res.status(500).json({
            message: 'Internal server error'
        });
    }
});

app.listen(PORT, () => {
    console.log("http://localhost:5000")
})
