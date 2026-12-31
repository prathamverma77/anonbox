// DELETE /api/delete-message/[messageid]: authenticated endpoint that validates ObjectIds and pulls a single message from the user's inbox.
import UserModel from '@/model/User';
import { getServerSession } from 'next-auth';
import dbConnect from '@/lib/dbConnect';
import { authOptions } from '../../auth/[...nextauth]/options';
import mongoose from 'mongoose';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ messageid: string }> }
) {
  const session = await getServerSession(authOptions);
  const user = session?.user;

  if (!user?._id) {
    return Response.json(
      { success: false, message: 'Not authenticated' },
      { status: 401 }
    );
  }

  if (!mongoose.isValidObjectId(user._id)) {
    return Response.json(
      { success: false, message: 'Invalid user ID' },
      { status: 400 }
    );
  }

  const { messageid } = await context.params;
  if (!mongoose.isValidObjectId(messageid)) {
    return Response.json(
      { success: false, message: 'Invalid message ID' },
      { status: 400 }
    );
  }

  try {
    await dbConnect();

    const messageObjectId = new mongoose.Types.ObjectId(messageid);

    const updateResult = await UserModel.updateOne(
      { _id: user._id },
      { $pull: { messages: { _id: messageObjectId } } }
    );

    if (updateResult.modifiedCount === 0) {
      return Response.json(
        { message: 'Message not found or already deleted', success: false },
        { status: 404 }
      );
    }

    return Response.json(
      { message: 'Message deleted', success: true },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error deleting message:', error);
    return Response.json(
      { message: 'Error deleting message', success: false },
      { status: 500 }
    );
  }
}