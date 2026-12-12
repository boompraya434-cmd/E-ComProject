import { Request,Response } from "express";
import {db} from "../prisma/db.js";

export async function getOrders(req: Request,res: Response){
    try{
        const orders = await db.orm.public.Order.all();
        res.json(orders);
    }catch(error){
        console.error(error);
        res.status(500).json({message: 'ดึงข้อมูลคำสั่งซื้อไม่สำเร็จ'});
    }
}

export async function createOrder(req:Request, res: Response) {
    const { customer_name, customer_phone, shipping_address, payment_method, items } = req.body;

    if(!customer_name || !customer_phone || !shipping_address || !payment_method || !Array.isArray(items) || items.length === 0)
        return res.status(400).json({message: 'กรุณากรอกข้อมูลการสั่งซื้อและรายการสินค้าให้ครบถ้วน'});

    try{
        let totalPrice = 0;
        const preparedItems = [];

        for(const item of items){
            const product = await db.orm.public.Product.where({id: Number(item.product_id)}).first();
            if(!product)
                return res.status(404).json({ message: `ไม่พบสินค้ารหัส ${item.product_id}` });

            const qty = Number(item.quantity);
            if(isNaN(qty) || qty <= 0)
                return res.status(400).json({message: 'จำนวนสินค้าไม่ถูกต้อง'})

            if(product.stock_quantity < qty)
                return res.status(400).json({ message: `สินค้า "${product.name}" มีสต็อกไม่เพียงพอ (เหลือ ${product.stock_quantity} ชิ้น)` });

            const unitPrice = Number(product.price);
            const itemTotal = unitPrice * qty;
            totalPrice += itemTotal;
            
            preparedItems.push({
                product_id: product.id,
                product_name: product.name,
                price: unitPrice.toFixed(2),
                quantity: qty,
                total: itemTotal.toFixed(2),
                current_stock: product.stock_quantity,
            });
        }

        const newOrder = await db.orm.public.Order.create({
            customer_name: String(customer_name).trim(),
            customer_phone: String(customer_phone).trim(),
            shipping_address: String(shipping_address).trim(),
            total_price: totalPrice.toFixed(2),
            payment_method: String(payment_method).trim(),
        });

        for (const item of preparedItems) {
            await db.orm.public.OrderItem.create({
                order_id: newOrder.id,
                product_id: item.product_id,
                product_name: item.product_name,
                price: item.price,
                discount: '0.00',
                quantity: item.quantity,
                total: item.total,
            });

            await db.orm.public.Product.where({ id: item.product_id }).update({
                stock_quantity: item.current_stock - item.quantity,
            });
        }
        res.status(201).json({ message: 'สั่งซื้อสินค้าสำเร็จ', order: newOrder });
    }catch(error){
        console.error(error);
        res.status(500).json({message: 'สร้างคำสั่งซื้อไม่สำเร็จ'})
    }
}

export async function updateOrderStatus(req: Request, res: Response) {
    const id = Number(req.params.id);
    if (isNaN(id)) {
        return res.status(400).json({ message: 'รหัสคำสั่งซื้อไม่ถูกต้อง' });
    }

    const { status } = req.body;
    if (!status || typeof status !== 'string' || status.trim() === '') {
        return res.status(400).json({ message: 'กรุณาระบุสถานะคำสั่งซื้อ' });
    }

    try {
        const updatedOrder = await db.orm.public.Order.where({ id }).update({
            status: status.trim(),
        });
        if (!updatedOrder) {
            return res.status(404).json({ message: 'ไม่พบคำสั่งซื้อนี้' });
        }
        res.json(updatedOrder);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'อัปเดตสถานะคำสั่งซื้อไม่สำเร็จ' });
    }
}