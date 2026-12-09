import {Request , Response} from 'express';
import {db} from '../prisma/db.js';

export async function getCategories(req : Request, res: Response) {
    try{
        const categories = await db.orm.public.Category.all();
        res.json(categories)
    }catch(error){
        console.error(error)
        res.status(500).json({
            message: 'Can not get the data'
        });
    }
}

export async function createCategory(req: Request, res: Response){
    const {name} = req.body;
    if(!name || typeof name  !== 'string' || name.trim() === ''){
        return res.status(400).json({
            message: 'กรุณากรอกชื่อสินค้า'
        });
    }

    try{
        const newCategory = await db.orm.public.Category.create({ name : name.trim() });
        res.status(201).json(newCategory)
    }catch(error) {
        console.error(error)
        res.status(500).json({
            message: 'บันทึกไม่สำเร็จ'
        });
    }
}