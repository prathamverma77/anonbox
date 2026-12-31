'use client';

// Dashboard message card: displays a received message, timestamp, and confirmation dialog to delete it.
import React, { useState } from 'react';
import axios, { AxiosError } from 'axios';
import dayjs from 'dayjs';
import { Loader2, X } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ApiResponse } from '@/types/ApiResponse';
import { Message } from '@/types/Message';
import { toast } from 'react-toastify';

type MessageCardProps = {
  message: Message;
  onMessageDelete: (messageId: string) => void;
};

export function MessageCard({ message, onMessageDelete }: MessageCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteConfirm = async (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    event.preventDefault();
    if (isDeleting) return;
    setIsDeleting(true);

    try {
      const messageId = String(message._id);
      const response = await axios.delete<ApiResponse>(
        `/api/delete-message/${messageId}`
      );

      toast.success(response.data.message || 'Message deleted');
      setIsOpen(false);
      onMessageDelete(messageId);
    } catch (error) {
      const axiosError = error as AxiosError<ApiResponse>;
      toast.error(
        axiosError.response?.data.message || 'Failed to delete message'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Card className="border-border bg-background hover:border-primary/60 transition-colors">
      <CardHeader>
        <div className="flex justify-between items-start gap-4">
          <CardTitle className="text-base break-words min-w-0">
            {message.content}
          </CardTitle>

          <AlertDialog
            open={isOpen}
            onOpenChange={(nextOpen) => {
              if (!isDeleting) setIsOpen(nextOpen);
            }}
          >
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                size="icon"
                aria-label="Delete message"
                disabled={isDeleting}
                className="shrink-0"
              >
                <X className="w-4 h-4" />
              </Button>
            </AlertDialogTrigger>

            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                <AlertDialogDescription>
                  This action cannot be undone. This will permanently delete
                  this message.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeleting}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDeleteConfirm}
                  disabled={isDeleting}
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    'Continue'
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        <div className="text-sm text-muted-foreground mt-2">
          {dayjs(message.createdAt).format('MMM D, YYYY h:mm A')}
        </div>
      </CardHeader>
    </Card>
  );
}
