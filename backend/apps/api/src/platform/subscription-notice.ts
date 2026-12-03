import type {Prisma} from '@operix/database';
/** Reuses notification records; stable numbers deduplicate repeated jobs across API instances. */
export async function subscriptionNotice(tx:Prisma.TransactionClient,organizationId:string,event:string,key:string,actor:string){
 const members=await tx.organizationUser.findMany({where:{organizationId,status:'ACTIVE',user:{status:'ACTIVE'},OR:[{isOwner:true},{role:{permissions:{has:'billing.view'}}}]},select:{userId:true},take:200});
 await tx.businessRecord.createMany({skipDuplicates:true,data:members.map(m=>({organizationId,module:'notifications',type:'subscription-notice',number:`SUB-${key}-${m.userId}`,name:event,status:'ACTIVE' as const,createdBy:actor,updatedBy:actor,data:{recipientUserId:m.userId,event,channel:'in_app',emailState:'PENDING',attempts:0}}))});
}
