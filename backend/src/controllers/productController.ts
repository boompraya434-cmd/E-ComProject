import {Request, Response} from 'express';
import {db} from '../prisma/db.js';

export async function getProducts(req: Request,res : Response) {
    try{
        const products = await db.orm.public.Product.all()
        res.json(products)
    }catch(error){
        console.error(error)
        res.status(500).json({
            message: 'ดึงข้อมูลสินค้าไม่สำเร็จ'
        })
    }
}

export async function createProduct(req: Request, res: Response) {
    const {category_id, name, description, price, stock_quantity,image_url} = req.body;

    if( !category_id || !name || typeof name !== 'string' || name.trim() === '' || price === undefined || price === null || isNaN(Number(price)) || Number(price) < 0 ){
        return res.status(400).json({
            message: 'กรุณากรอกรายละเอียดสินค้า'
        })
    }
    try{
        const newProduct = await db.orm.public.Product.create({
            category_id: Number(category_id),
            name: name.trim(),
            description: description ? String(description).trim() : null ,
            price: String(price),
            stock_quantity: stock_quantity !== undefined ? Number(stock_quantity) : 0,
            image_url: image_url ? String(image_url).trim() : null,
        });

        res.status(201).json(newProduct);
    }catch(error){
        console.error(error);
        res.status(500).json({
            message: 'บัญทึกข้อมูลสินค้าไม่สำเร็จ'
        })
    }
}